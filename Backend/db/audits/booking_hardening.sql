-- Read-only pre-migration audit for 004..008. Run against a post-003 schema:
--   psql -v ON_ERROR_STOP=1 -f Backend/db/audits/booking_hardening.sql "$DATABASE_URL"
-- Every row of the summary must show offending_rows = 0 before applying 004 (and 006 for reward checks).
-- Detail queries at the bottom list the offending ids. No data is modified.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;

WITH claims AS (
  SELECT d.id AS detail_id, d.booking_id, rs.room_id,
         daterange(d.check_in_date, d.check_out_date, '[)') AS stay,
         CASE b.status
           WHEN 'pending'   THEN tstzrange(b.created_at, b.expires_at, '[)')
           WHEN 'confirmed' THEN tstzrange(b.created_at, NULL, '[)')
         END AS held
    FROM public.booking_details d
    JOIN public.bookings b ON b.id = d.booking_id
    JOIN public.room_snapshot rs ON rs.id = d.room_snapshot_id
   WHERE b.status IN ('pending','confirmed')
     AND d.check_in_date IS NOT NULL AND d.check_out_date IS NOT NULL AND d.check_out_date > d.check_in_date
     AND b.created_at IS NOT NULL AND (b.status <> 'pending' OR (b.expires_at IS NOT NULL AND b.expires_at > b.created_at))
), checks(check_name, offending_rows) AS (
  SELECT 'bookings.null_required', count(*) FROM public.bookings
   WHERE user_id IS NULL OR status IS NULL OR created_at IS NULL OR subtotal IS NULL OR discount_amount IS NULL OR total_price IS NULL
  UNION ALL SELECT 'bookings.invalid_status', count(*) FROM public.bookings
   WHERE status IS NOT NULL AND status NOT IN ('pending','confirmed','cancelled','completed')
  UNION ALL SELECT 'bookings.nonfinite_timestamps', count(*) FROM public.bookings
   WHERE (created_at IS NOT NULL AND NOT isfinite(created_at)) OR (expires_at IS NOT NULL AND NOT isfinite(expires_at))
  UNION ALL SELECT 'bookings.negative_or_overflow_amounts', count(*) FROM public.bookings
   WHERE subtotal < 0 OR subtotal > 9223372036854775807 OR discount_amount < 0 OR discount_amount > subtotal OR total_price < 0
  UNION ALL SELECT 'bookings.total_price_mismatch', count(*) FROM public.bookings
   WHERE total_price IS DISTINCT FROM subtotal - discount_amount
  UNION ALL SELECT 'bookings.non_cancelled_total_not_positive', count(*) FROM public.bookings
   WHERE status IS DISTINCT FROM 'cancelled' AND total_price <= 0
  UNION ALL SELECT 'bookings.pending_without_expiry', count(*) FROM public.bookings
   WHERE status = 'pending' AND expires_at IS NULL
  UNION ALL SELECT 'bookings.expiry_not_after_creation', count(*) FROM public.bookings
   WHERE expires_at IS NOT NULL AND created_at IS NOT NULL AND expires_at <= created_at
  UNION ALL SELECT 'bookings.without_details', count(*) FROM public.bookings b
   WHERE NOT EXISTS (SELECT 1 FROM public.booking_details d WHERE d.booking_id = b.id)
  UNION ALL SELECT 'booking_details.null_required', count(*) FROM public.booking_details
   WHERE booking_id IS NULL OR accommodation_snapshot_id IS NULL OR room_snapshot_id IS NULL OR check_in_date IS NULL
      OR check_out_date IS NULL OR quantity IS NULL OR guests IS NULL OR subtotal IS NULL
  UNION ALL SELECT 'booking_details.invalid_dates', count(*) FROM public.booking_details
   WHERE check_in_date IS NOT NULL AND check_out_date IS NOT NULL
     AND (NOT isfinite(check_in_date) OR NOT isfinite(check_out_date)
          OR check_out_date - check_in_date NOT BETWEEN 1 AND 365)
  UNION ALL SELECT 'booking_details.invalid_quantity_or_guests', count(*) FROM public.booking_details
   WHERE quantity IS DISTINCT FROM 1 OR guests NOT BETWEEN 1 AND 100
  UNION ALL SELECT 'booking_details.negative_or_overflow_subtotal', count(*) FROM public.booking_details
   WHERE subtotal < 0 OR subtotal > 9223372036854775807
  UNION ALL SELECT 'booking_details.accommodation_room_mismatch', count(*)
    FROM public.booking_details d
    JOIN public.room_snapshot rs ON rs.id = d.room_snapshot_id
    JOIN public.room r ON r.id = rs.room_id
    JOIN public.accommodation_snapshot a ON a.id = d.accommodation_snapshot_id
   WHERE r.accommodation_id IS DISTINCT FROM a.accommodation_id
  UNION ALL SELECT 'room_snapshot.null_room_id', count(*) FROM public.room_snapshot WHERE room_id IS NULL
  UNION ALL SELECT 'room.capacity_out_of_range', count(*) FROM public.room WHERE capacity NOT BETWEEN 1 AND 100
  UNION ALL SELECT 'booking_details.overlapping_claims', count(*)
    FROM claims x JOIN claims y ON x.room_id = y.room_id AND x.detail_id < y.detail_id
     AND x.stay && y.stay AND x.held && y.held
  UNION ALL SELECT 'users.null_or_negative_points', count(*) FROM public.users
   WHERE loyalty_points IS NULL OR loyalty_points < 0
  UNION ALL SELECT 'users.points_ledger_mismatch', count(*) FROM public.users u
    LEFT JOIN (SELECT user_id, sum(delta) AS balance FROM public.reward_ledger GROUP BY user_id) l ON l.user_id = u.id
   WHERE coalesce(u.loyalty_points, 0) <> coalesce(l.balance, 0)
  UNION ALL SELECT 'reward_ledger.out_of_cap', count(*) FROM public.reward_ledger
   WHERE balance_after NOT BETWEEN 0 AND 9007199254740991 OR delta NOT BETWEEN -9007199254740991 AND 9007199254740991
  UNION ALL SELECT 'reward_ledger.last_balance_mismatch', count(*) FROM (
      SELECT DISTINCT ON (user_id) user_id, balance_after FROM public.reward_ledger ORDER BY user_id, created_at DESC, id DESC
    ) last JOIN public.users u ON u.id = last.user_id
   WHERE u.loyalty_points IS DISTINCT FROM last.balance_after
  UNION ALL SELECT 'bookings.completed_missing_reward_ledger', count(*) FROM public.bookings b
   WHERE b.status = 'completed' AND NOT EXISTS (
     SELECT 1 FROM public.reward_ledger l WHERE l.user_id = b.user_id AND l.idempotency_key = 'COMPLETED:' || b.id::text)
  UNION ALL SELECT 'payments.success_sum_mismatch_for_completed', count(*) FROM public.bookings b
   WHERE b.status = 'completed' AND coalesce((SELECT sum(p.amount) FROM public.payments p
          WHERE p.booking_id = b.id AND LOWER(p.status) = 'success'), 0) <> b.total_price
)
SELECT check_name, offending_rows FROM checks ORDER BY (offending_rows = 0), check_name;

-- Detail: bookings with invalid scalar data
SELECT id, user_id, status, created_at, expires_at, subtotal, discount_amount, total_price
  FROM public.bookings
 WHERE user_id IS NULL OR status IS NULL OR created_at IS NULL OR subtotal IS NULL OR discount_amount IS NULL OR total_price IS NULL
    OR status NOT IN ('pending','confirmed','cancelled','completed')
    OR subtotal < 0 OR discount_amount < 0 OR discount_amount > subtotal OR total_price IS DISTINCT FROM subtotal - discount_amount
    OR (status <> 'cancelled' AND total_price <= 0)
    OR (status = 'pending' AND expires_at IS NULL)
    OR (expires_at IS NOT NULL AND created_at IS NOT NULL AND expires_at <= created_at)
 ORDER BY id LIMIT 200;

-- Detail: overlapping active claims (same physical room across snapshots)
SELECT x.room_id, x.booking_id AS booking_a, y.booking_id AS booking_b, x.stay AS stay_a, y.stay AS stay_b,
       x.held AS held_a, y.held AS held_b, (x.held @> transaction_timestamp() AND y.held @> transaction_timestamp()) AS active_now
  FROM (SELECT d.id AS detail_id, d.booking_id, rs.room_id, daterange(d.check_in_date, d.check_out_date, '[)') AS stay,
               CASE b.status WHEN 'pending' THEN tstzrange(b.created_at, b.expires_at, '[)') ELSE tstzrange(b.created_at, NULL, '[)') END AS held
          FROM public.booking_details d JOIN public.bookings b ON b.id = d.booking_id
          JOIN public.room_snapshot rs ON rs.id = d.room_snapshot_id
         WHERE b.status IN ('pending','confirmed') AND d.check_out_date > d.check_in_date
           AND b.created_at IS NOT NULL AND (b.status = 'confirmed' OR b.expires_at > b.created_at)) x
  JOIN (SELECT d.id AS detail_id, d.booking_id, rs.room_id, daterange(d.check_in_date, d.check_out_date, '[)') AS stay,
               CASE b.status WHEN 'pending' THEN tstzrange(b.created_at, b.expires_at, '[)') ELSE tstzrange(b.created_at, NULL, '[)') END AS held
          FROM public.booking_details d JOIN public.bookings b ON b.id = d.booking_id
          JOIN public.room_snapshot rs ON rs.id = d.room_snapshot_id
         WHERE b.status IN ('pending','confirmed') AND d.check_out_date > d.check_in_date
           AND b.created_at IS NOT NULL AND (b.status = 'confirmed' OR b.expires_at > b.created_at)) y
    ON x.room_id = y.room_id AND x.detail_id < y.detail_id AND x.stay && y.stay AND x.held && y.held
 ORDER BY x.room_id, x.booking_id LIMIT 200;

-- Detail: points/ledger drift
SELECT u.id AS user_id, u.loyalty_points, coalesce(l.balance, 0) AS ledger_sum
  FROM public.users u
  LEFT JOIN (SELECT user_id, sum(delta) AS balance FROM public.reward_ledger GROUP BY user_id) l ON l.user_id = u.id
 WHERE coalesce(u.loyalty_points, 0) <> coalesce(l.balance, 0) OR u.loyalty_points IS NULL
 ORDER BY u.id LIMIT 200;

-- Detail: COMPLETED bookings with no reward ledger row (decide backfill policy; 006 does not insert any)
SELECT b.id AS booking_id, b.user_id, b.total_price, b.created_at
  FROM public.bookings b
 WHERE b.status = 'completed' AND NOT EXISTS (
   SELECT 1 FROM public.reward_ledger l WHERE l.user_id = b.user_id AND l.idempotency_key = 'COMPLETED:' || b.id::text)
 ORDER BY b.created_at, b.id LIMIT 200;

COMMIT;
