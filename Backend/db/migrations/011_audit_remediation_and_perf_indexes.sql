-- 011: Audit remediation invariants, paid pre-check-in cancellation refund workflow, and operations/search covering indexes.
BEGIN;

-- 1. Missing foreign keys & uniqueness invariants on bookings, vouchers, and promotions.
ALTER TABLE public.bookings
 ADD CONSTRAINT bookings_promotion_id_fkey FOREIGN KEY (promotion_id) REFERENCES public.partner_promotions(id),
 ADD CONSTRAINT bookings_voucher_id_fkey FOREIGN KEY (voucher_id) REFERENCES public.reward_vouchers(id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_reward_vouchers_booking_id
 ON public.reward_vouchers (booking_id)
 WHERE booking_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_bookings_user_active_promotion
 ON public.bookings (user_id, promotion_id)
 WHERE promotion_id IS NOT NULL AND status <> 'cancelled';

-- 2. Room price and payment domain integrity checks.
ALTER TABLE public.room
 ALTER COLUMN price SET NOT NULL,
 ADD CONSTRAINT ck_room_price_positive CHECK (price > 0);

ALTER TABLE public.payments
 ADD CONSTRAINT ck_payments_amount_nonneg CHECK (amount IS NULL OR amount >= 0),
 ADD CONSTRAINT ck_payments_status CHECK (status IS NULL OR status IN ('pending','success','failed','refunded'));

-- 3. Expand payment_anomalies & payment_case_events for BOOKING_CANCELLED_REFUND (including bookings confirmed without an incoming transfer row or alongside an earlier OVERPAID case).
ALTER TABLE public.payment_anomalies
 DROP CONSTRAINT IF EXISTS uq_payment_anomalies_transfer,
 DROP CONSTRAINT IF EXISTS ck_payment_anomalies_case;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_anomalies_transfer_reason
 ON public.payment_anomalies (transfer_id, coalesce(case_reason, reason))
 WHERE transfer_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_anomalies_booking_cancel_refund
 ON public.payment_anomalies (booking_id, payment_id)
 WHERE case_reason = 'BOOKING_CANCELLED_REFUND';

ALTER TABLE public.payment_anomalies
 ADD CONSTRAINT ck_payment_anomalies_case CHECK (
   (transfer_id IS NULL AND case_reason IS NULL AND case_status = 'LEGACY_REVIEW' AND refund_due_amount IS NULL)
   OR (case_reason IS NOT NULL
       AND (transfer_id IS NOT NULL
            OR (case_reason = 'BOOKING_CANCELLED_REFUND' AND booking_id IS NOT NULL AND payment_id IS NOT NULL))
       AND case_reason IN (
           'LATE_PAYMENT','UNDERPAID','OVERPAID','BOOKING_CONFIRMATION_BLOCKED',
           'UNMATCHED','DUPLICATE_PAYMENT','TRANSACTION_REUSED','IDENTITY_CONFLICT',
           'BOOKING_CANCELLED_REFUND')
       AND case_status IN (
           'OPEN','REFUND_PENDING','REFUNDED','APPLIED_TO_PAYMENT','RESOLVED_MANUAL','DISMISSED')));

ALTER TABLE public.payment_case_events
 ALTER COLUMN transfer_id DROP NOT NULL,
 ADD CONSTRAINT ck_payment_case_events_target CHECK (transfer_id IS NOT NULL OR anomaly_id IS NOT NULL);

-- 4. Composite & covering indexes for < 300ms p95 Partner/Admin operations, catalog search, and recommendations.
CREATE INDEX IF NOT EXISTS ix_bookings_promotion_id
 ON public.bookings (promotion_id) WHERE promotion_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_bookings_voucher_id
 ON public.bookings (voucher_id) WHERE voucher_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_bookings_status_created
 ON public.bookings (status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS ix_bookings_user_created
 ON public.bookings (user_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS ix_bookings_user_status_created
 ON public.bookings (user_id, status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS ix_booking_details_booking_acc_snap
 ON public.booking_details (booking_id, accommodation_snapshot_id);

CREATE INDEX IF NOT EXISTS ix_booking_details_acc_snap_booking
 ON public.booking_details (accommodation_snapshot_id, booking_id);

CREATE INDEX IF NOT EXISTS ix_booking_details_room_snap_dates
 ON public.booking_details (room_snapshot_id, check_in_date, check_out_date, booking_id);

CREATE INDEX IF NOT EXISTS ix_acc_snapshot_acc_id_id
 ON public.accommodation_snapshot (accommodation_id, id);

CREATE INDEX IF NOT EXISTS ix_room_snapshot_room_id_id
 ON public.room_snapshot (room_id, id);

CREATE INDEX IF NOT EXISTS ix_accommodations_partner_status
 ON public.accommodations (partner_id, status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS ix_accommodations_status_created
 ON public.accommodations (status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS ix_room_acc_status_price
 ON public.room (accommodation_id, status, price ASC, id ASC);

CREATE INDEX IF NOT EXISTS ix_payments_status_created
 ON public.payments (status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS ix_payments_booking_status_created
 ON public.payments (booking_id, status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS ix_reviews_acc_hidden_created
 ON public.reviews (accommodation_id, hidden, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS ix_favorites_user_acc
 ON public.favorites (user_id, accommodation_id);

CREATE INDEX IF NOT EXISTS ix_payment_anomalies_booking_created
 ON public.payment_anomalies (booking_id, created_at DESC, id DESC) WHERE booking_id IS NOT NULL;

-- 5. ACID sharded operations rollups & booking-partner ownership index for O(1) Partner/Admin statistics and pagination counts.
CREATE TABLE IF NOT EXISTS public.booking_partner_owners (
 booking_id uuid NOT NULL,
 partner_id uuid NOT NULL,
 detail_count integer NOT NULL CHECK (detail_count > 0),
 PRIMARY KEY (booking_id, partner_id)
);

CREATE INDEX IF NOT EXISTS ix_booking_partner_owners_partner_booking
 ON public.booking_partner_owners (partner_id, booking_id);

CREATE TABLE IF NOT EXISTS public.operations_booking_rollup (
 is_global boolean NOT NULL,
 scope_id uuid NOT NULL,
 status varchar(32) NOT NULL,
 bucket smallint NOT NULL CHECK (bucket BETWEEN 0 AND 63),
 booking_count bigint NOT NULL DEFAULT 0,
 PRIMARY KEY (is_global, scope_id, status, bucket)
);

CREATE TABLE IF NOT EXISTS public.operations_payment_rollup (
 is_global boolean NOT NULL,
 scope_id uuid NOT NULL,
 status varchar(32) NOT NULL,
 bucket smallint NOT NULL CHECK (bucket BETWEEN 0 AND 63),
 payment_count bigint NOT NULL DEFAULT 0,
 total_amount numeric(19, 2) NOT NULL DEFAULT 0,
 PRIMARY KEY (is_global, scope_id, status, bucket)
);

CREATE OR REPLACE FUNCTION public.rebuild_operations_rollups()
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
 DELETE FROM public.booking_partner_owners;
 DELETE FROM public.operations_booking_rollup;
 DELETE FROM public.operations_payment_rollup;

 INSERT INTO public.booking_partner_owners (booking_id, partner_id, detail_count)
 SELECT d.booking_id, a.partner_id, count(*)::integer
 FROM public.booking_details d
 JOIN public.accommodation_snapshot s ON s.id = d.accommodation_snapshot_id
 JOIN public.accommodations a ON a.id = s.accommodation_id
 WHERE d.booking_id IS NOT NULL AND a.partner_id IS NOT NULL
 GROUP BY d.booking_id, a.partner_id;

 INSERT INTO public.operations_booking_rollup (is_global, scope_id, status, bucket, booking_count)
 SELECT true, '00000000-0000-0000-0000-000000000000'::uuid, coalesce(b.status, ''),
        (abs(hashtext(b.id::text)) & 63)::smallint, count(*)::bigint
 FROM public.bookings b
 GROUP BY coalesce(b.status, ''), (abs(hashtext(b.id::text)) & 63)::smallint
 UNION ALL
 SELECT false, o.partner_id, coalesce(b.status, ''),
        (abs(hashtext(b.id::text)) & 63)::smallint, count(*)::bigint
 FROM public.bookings b
 JOIN public.booking_partner_owners o ON o.booking_id = b.id
 GROUP BY o.partner_id, coalesce(b.status, ''), (abs(hashtext(b.id::text)) & 63)::smallint;

 INSERT INTO public.operations_payment_rollup (is_global, scope_id, status, bucket, payment_count, total_amount)
 SELECT true, '00000000-0000-0000-0000-000000000000'::uuid, coalesce(p.status, ''),
        (abs(hashtext(coalesce(p.booking_id, p.id)::text)) & 63)::smallint,
        count(*)::bigint, coalesce(sum(coalesce(p.amount, 0)), 0)
 FROM public.payments p
 GROUP BY coalesce(p.status, ''), (abs(hashtext(coalesce(p.booking_id, p.id)::text)) & 63)::smallint
 UNION ALL
 SELECT false, o.partner_id, coalesce(p.status, ''),
        (abs(hashtext(coalesce(p.booking_id, p.id)::text)) & 63)::smallint,
        count(*)::bigint, coalesce(sum(coalesce(p.amount, 0)), 0)
 FROM public.payments p
 JOIN public.booking_partner_owners o ON o.booking_id = p.booking_id
 GROUP BY o.partner_id, coalesce(p.status, ''), (abs(hashtext(coalesce(p.booking_id, p.id)::text)) & 63)::smallint;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_operations_truncate_rebuild()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
 PERFORM public.rebuild_operations_rollups();
 RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_bookings_rollup_ins()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM new_rows) THEN
   RETURN NULL;
 END IF;
 PERFORM pg_advisory_xact_lock(20261219, bkt)
 FROM (SELECT DISTINCT (abs(hashtext(id::text)) & 63)::integer AS bkt FROM new_rows ORDER BY 1) l;

 INSERT INTO public.operations_booking_rollup (is_global, scope_id, status, bucket, booking_count)
 SELECT is_global, scope_id, st, bkt, sum(cnt)::bigint
 FROM (
   SELECT true AS is_global, '00000000-0000-0000-0000-000000000000'::uuid AS scope_id,
          coalesce(b.status, '') AS st, (abs(hashtext(b.id::text)) & 63)::smallint AS bkt, 1 AS cnt
   FROM new_rows b
   UNION ALL
   SELECT false, o.partner_id, coalesce(b.status, ''), (abs(hashtext(b.id::text)) & 63)::smallint, 1
   FROM new_rows b
   JOIN public.booking_partner_owners o ON o.booking_id = b.id
 ) d
 GROUP BY is_global, scope_id, st, bkt
 ORDER BY is_global, scope_id, st, bkt
 ON CONFLICT (is_global, scope_id, status, bucket)
 DO UPDATE SET booking_count = public.operations_booking_rollup.booking_count + EXCLUDED.booking_count;
 RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_bookings_rollup_upd()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM old_rows o JOIN new_rows n ON n.id = o.id WHERE o.status IS DISTINCT FROM n.status
 ) THEN
   RETURN NULL;
 END IF;
 PERFORM pg_advisory_xact_lock(20261219, bkt)
 FROM (
   SELECT DISTINCT (abs(hashtext(n.id::text)) & 63)::integer AS bkt
   FROM old_rows o JOIN new_rows n ON n.id = o.id
   WHERE o.status IS DISTINCT FROM n.status
   ORDER BY 1
 ) l;

 INSERT INTO public.operations_booking_rollup (is_global, scope_id, status, bucket, booking_count)
 SELECT is_global, scope_id, st, bkt, sum(cnt)::bigint
 FROM (
   SELECT true AS is_global, '00000000-0000-0000-0000-000000000000'::uuid AS scope_id,
          coalesce(o.status, '') AS st, (abs(hashtext(o.id::text)) & 63)::smallint AS bkt, -1 AS cnt
   FROM old_rows o JOIN new_rows n ON n.id = o.id WHERE o.status IS DISTINCT FROM n.status
   UNION ALL
   SELECT true, '00000000-0000-0000-0000-000000000000'::uuid,
          coalesce(n.status, ''), (abs(hashtext(n.id::text)) & 63)::smallint, 1
   FROM old_rows o JOIN new_rows n ON n.id = o.id WHERE o.status IS DISTINCT FROM n.status
   UNION ALL
   SELECT false, ow.partner_id, coalesce(o.status, ''), (abs(hashtext(o.id::text)) & 63)::smallint, -1
   FROM old_rows o JOIN new_rows n ON n.id = o.id
   JOIN public.booking_partner_owners ow ON ow.booking_id = o.id
   WHERE o.status IS DISTINCT FROM n.status
   UNION ALL
   SELECT false, ow.partner_id, coalesce(n.status, ''), (abs(hashtext(n.id::text)) & 63)::smallint, 1
   FROM old_rows o JOIN new_rows n ON n.id = o.id
   JOIN public.booking_partner_owners ow ON ow.booking_id = n.id
   WHERE o.status IS DISTINCT FROM n.status
 ) d
 GROUP BY is_global, scope_id, st, bkt
 HAVING sum(cnt) <> 0
 ORDER BY is_global, scope_id, st, bkt
 ON CONFLICT (is_global, scope_id, status, bucket)
 DO UPDATE SET booking_count = public.operations_booking_rollup.booking_count + EXCLUDED.booking_count;
 RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_bookings_rollup_del()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM old_rows) THEN
   RETURN NULL;
 END IF;
 PERFORM pg_advisory_xact_lock(20261219, bkt)
 FROM (SELECT DISTINCT (abs(hashtext(id::text)) & 63)::integer AS bkt FROM old_rows ORDER BY 1) l;

 WITH removed_owners AS (
   DELETE FROM public.booking_partner_owners ow
   USING old_rows b
   WHERE ow.booking_id = b.id
   RETURNING ow.partner_id, coalesce(b.status, '') AS st, (abs(hashtext(b.id::text)) & 63)::smallint AS bkt
 )
 INSERT INTO public.operations_booking_rollup (is_global, scope_id, status, bucket, booking_count)
 SELECT is_global, scope_id, st, bkt, sum(cnt)::bigint
 FROM (
   SELECT true AS is_global, '00000000-0000-0000-0000-000000000000'::uuid AS scope_id,
          coalesce(b.status, '') AS st, (abs(hashtext(b.id::text)) & 63)::smallint AS bkt, -1 AS cnt
   FROM old_rows b
   UNION ALL
   SELECT false, ro.partner_id, ro.st, ro.bkt, -1
   FROM removed_owners ro
 ) d
 GROUP BY is_global, scope_id, st, bkt
 ORDER BY is_global, scope_id, st, bkt
 ON CONFLICT (is_global, scope_id, status, bucket)
 DO UPDATE SET booking_count = public.operations_booking_rollup.booking_count + EXCLUDED.booking_count;
 RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_booking_details_rollup_ins()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM new_rows WHERE booking_id IS NOT NULL) THEN
   RETURN NULL;
 END IF;
 PERFORM pg_advisory_xact_lock(20261219, bkt)
 FROM (
   SELECT DISTINCT (abs(hashtext(booking_id::text)) & 63)::integer AS bkt
   FROM new_rows WHERE booking_id IS NOT NULL ORDER BY 1
 ) l;

 WITH added AS (
   SELECT d.booking_id, a.partner_id, count(*)::integer AS cnt
   FROM new_rows d
   JOIN public.accommodation_snapshot s ON s.id = d.accommodation_snapshot_id
   JOIN public.accommodations a ON a.id = s.accommodation_id
   WHERE d.booking_id IS NOT NULL AND a.partner_id IS NOT NULL
   GROUP BY d.booking_id, a.partner_id
 ),
 upserted AS (
   INSERT INTO public.booking_partner_owners (booking_id, partner_id, detail_count)
   SELECT booking_id, partner_id, cnt
   FROM added
   ORDER BY booking_id, partner_id
   ON CONFLICT (booking_id, partner_id)
   DO UPDATE SET detail_count = public.booking_partner_owners.detail_count + EXCLUDED.detail_count
   RETURNING booking_id, partner_id, detail_count
 ),
 first_owned AS (
   SELECT u.booking_id, u.partner_id
   FROM upserted u
   JOIN added a ON a.booking_id = u.booking_id AND a.partner_id = u.partner_id
   WHERE u.detail_count = a.cnt
 ),
 b_up AS (
   INSERT INTO public.operations_booking_rollup (is_global, scope_id, status, bucket, booking_count)
   SELECT false, fo.partner_id, coalesce(b.status, ''),
          (abs(hashtext(b.id::text)) & 63)::smallint, count(*)::bigint
   FROM first_owned fo
   JOIN public.bookings b ON b.id = fo.booking_id
   GROUP BY fo.partner_id, coalesce(b.status, ''), (abs(hashtext(b.id::text)) & 63)::smallint
   ORDER BY 1, 2, 3, 4
   ON CONFLICT (is_global, scope_id, status, bucket)
   DO UPDATE SET booking_count = public.operations_booking_rollup.booking_count + EXCLUDED.booking_count
 )
 INSERT INTO public.operations_payment_rollup (is_global, scope_id, status, bucket, payment_count, total_amount)
 SELECT false, fo.partner_id, coalesce(p.status, ''),
        (abs(hashtext(coalesce(p.booking_id, p.id)::text)) & 63)::smallint,
        count(*)::bigint, coalesce(sum(coalesce(p.amount, 0)), 0)
 FROM first_owned fo
 JOIN public.payments p ON p.booking_id = fo.booking_id
 GROUP BY fo.partner_id, coalesce(p.status, ''), (abs(hashtext(coalesce(p.booking_id, p.id)::text)) & 63)::smallint
 ORDER BY 1, 2, 3, 4
 ON CONFLICT (is_global, scope_id, status, bucket)
 DO UPDATE SET payment_count = public.operations_payment_rollup.payment_count + EXCLUDED.payment_count,
               total_amount = public.operations_payment_rollup.total_amount + EXCLUDED.total_amount;
 RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_booking_details_rollup_del()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM old_rows WHERE booking_id IS NOT NULL) THEN
   RETURN NULL;
 END IF;
 PERFORM pg_advisory_xact_lock(20261219, bkt)
 FROM (
   SELECT DISTINCT (abs(hashtext(booking_id::text)) & 63)::integer AS bkt
   FROM old_rows WHERE booking_id IS NOT NULL ORDER BY 1
 ) l;

 WITH removed AS (
   SELECT d.booking_id, a.partner_id, count(*)::integer AS cnt
   FROM old_rows d
   JOIN public.bookings b ON b.id = d.booking_id
   JOIN public.accommodation_snapshot s ON s.id = d.accommodation_snapshot_id
   JOIN public.accommodations a ON a.id = s.accommodation_id
   WHERE d.booking_id IS NOT NULL AND a.partner_id IS NOT NULL
   GROUP BY d.booking_id, a.partner_id
 ),
 decremented AS (
   UPDATE public.booking_partner_owners o
   SET detail_count = o.detail_count - r.cnt
   FROM removed r
   WHERE o.booking_id = r.booking_id AND o.partner_id = r.partner_id
   RETURNING o.booking_id, o.partner_id, o.detail_count
 ),
 no_longer_owned AS (
   DELETE FROM public.booking_partner_owners o
   USING decremented d
   WHERE o.booking_id = d.booking_id AND o.partner_id = d.partner_id AND d.detail_count <= 0
   RETURNING o.booking_id, o.partner_id
 ),
 b_down AS (
   INSERT INTO public.operations_booking_rollup (is_global, scope_id, status, bucket, booking_count)
   SELECT false, nlo.partner_id, coalesce(b.status, ''),
          (abs(hashtext(b.id::text)) & 63)::smallint, -count(*)::bigint
   FROM no_longer_owned nlo
   JOIN public.bookings b ON b.id = nlo.booking_id
   GROUP BY nlo.partner_id, coalesce(b.status, ''), (abs(hashtext(b.id::text)) & 63)::smallint
   ORDER BY 1, 2, 3, 4
   ON CONFLICT (is_global, scope_id, status, bucket)
   DO UPDATE SET booking_count = public.operations_booking_rollup.booking_count + EXCLUDED.booking_count
 )
 INSERT INTO public.operations_payment_rollup (is_global, scope_id, status, bucket, payment_count, total_amount)
 SELECT false, nlo.partner_id, coalesce(p.status, ''),
        (abs(hashtext(coalesce(p.booking_id, p.id)::text)) & 63)::smallint,
        -count(*)::bigint, -coalesce(sum(coalesce(p.amount, 0)), 0)
 FROM no_longer_owned nlo
 JOIN public.payments p ON p.booking_id = nlo.booking_id
 GROUP BY nlo.partner_id, coalesce(p.status, ''), (abs(hashtext(coalesce(p.booking_id, p.id)::text)) & 63)::smallint
 ORDER BY 1, 2, 3, 4
 ON CONFLICT (is_global, scope_id, status, bucket)
 DO UPDATE SET payment_count = public.operations_payment_rollup.payment_count + EXCLUDED.payment_count,
               total_amount = public.operations_payment_rollup.total_amount + EXCLUDED.total_amount;
 RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_booking_details_rollup_upd()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
 IF EXISTS (
   SELECT 1 FROM old_rows o JOIN new_rows n ON n.id = o.id
   WHERE o.booking_id IS DISTINCT FROM n.booking_id
      OR o.accommodation_snapshot_id IS DISTINCT FROM n.accommodation_snapshot_id
 ) THEN
   PERFORM public.rebuild_operations_rollups();
 END IF;
 RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_payments_rollup_ins()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM new_rows) THEN
   RETURN NULL;
 END IF;
 PERFORM pg_advisory_xact_lock(20261219, bkt)
 FROM (
   SELECT DISTINCT (abs(hashtext(coalesce(booking_id, id)::text)) & 63)::integer AS bkt
   FROM new_rows ORDER BY 1
 ) l;

 INSERT INTO public.operations_payment_rollup (is_global, scope_id, status, bucket, payment_count, total_amount)
 SELECT is_global, scope_id, st, bkt, sum(cnt)::bigint, sum(amt)
 FROM (
   SELECT true AS is_global, '00000000-0000-0000-0000-000000000000'::uuid AS scope_id,
          coalesce(p.status, '') AS st,
          (abs(hashtext(coalesce(p.booking_id, p.id)::text)) & 63)::smallint AS bkt,
          1 AS cnt, coalesce(p.amount, 0) AS amt
   FROM new_rows p
   UNION ALL
   SELECT false, o.partner_id, coalesce(p.status, ''),
          (abs(hashtext(coalesce(p.booking_id, p.id)::text)) & 63)::smallint,
          1, coalesce(p.amount, 0)
   FROM new_rows p
   JOIN public.booking_partner_owners o ON o.booking_id = p.booking_id
 ) d
 GROUP BY is_global, scope_id, st, bkt
 ORDER BY is_global, scope_id, st, bkt
 ON CONFLICT (is_global, scope_id, status, bucket)
 DO UPDATE SET payment_count = public.operations_payment_rollup.payment_count + EXCLUDED.payment_count,
               total_amount = public.operations_payment_rollup.total_amount + EXCLUDED.total_amount;
 RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_payments_rollup_upd()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM old_rows o JOIN new_rows n ON n.id = o.id
   WHERE o.status IS DISTINCT FROM n.status
      OR o.amount IS DISTINCT FROM n.amount
      OR o.booking_id IS DISTINCT FROM n.booking_id
 ) THEN
   RETURN NULL;
 END IF;
 PERFORM pg_advisory_xact_lock(20261219, bkt)
 FROM (
   SELECT DISTINCT bkt FROM (
     SELECT (abs(hashtext(coalesce(o.booking_id, o.id)::text)) & 63)::integer AS bkt
     FROM old_rows o JOIN new_rows n ON n.id = o.id
     WHERE o.status IS DISTINCT FROM n.status OR o.amount IS DISTINCT FROM n.amount OR o.booking_id IS DISTINCT FROM n.booking_id
     UNION
     SELECT (abs(hashtext(coalesce(n.booking_id, n.id)::text)) & 63)::integer AS bkt
     FROM old_rows o JOIN new_rows n ON n.id = o.id
     WHERE o.status IS DISTINCT FROM n.status OR o.amount IS DISTINCT FROM n.amount OR o.booking_id IS DISTINCT FROM n.booking_id
   ) u ORDER BY 1
 ) l;

 INSERT INTO public.operations_payment_rollup (is_global, scope_id, status, bucket, payment_count, total_amount)
 SELECT is_global, scope_id, st, bkt, sum(cnt)::bigint, sum(amt)
 FROM (
   SELECT true AS is_global, '00000000-0000-0000-0000-000000000000'::uuid AS scope_id,
          coalesce(o.status, '') AS st,
          (abs(hashtext(coalesce(o.booking_id, o.id)::text)) & 63)::smallint AS bkt,
          -1 AS cnt, -coalesce(o.amount, 0) AS amt
   FROM old_rows o JOIN new_rows n ON n.id = o.id
   WHERE o.status IS DISTINCT FROM n.status OR o.amount IS DISTINCT FROM n.amount OR o.booking_id IS DISTINCT FROM n.booking_id
   UNION ALL
   SELECT true, '00000000-0000-0000-0000-000000000000'::uuid,
          coalesce(n.status, ''),
          (abs(hashtext(coalesce(n.booking_id, n.id)::text)) & 63)::smallint,
          1, coalesce(n.amount, 0)
   FROM old_rows o JOIN new_rows n ON n.id = o.id
   WHERE o.status IS DISTINCT FROM n.status OR o.amount IS DISTINCT FROM n.amount OR o.booking_id IS DISTINCT FROM n.booking_id
   UNION ALL
   SELECT false, ow.partner_id, coalesce(o.status, ''),
          (abs(hashtext(coalesce(o.booking_id, o.id)::text)) & 63)::smallint,
          -1, -coalesce(o.amount, 0)
   FROM old_rows o JOIN new_rows n ON n.id = o.id
   JOIN public.booking_partner_owners ow ON ow.booking_id = o.booking_id
   WHERE o.status IS DISTINCT FROM n.status OR o.amount IS DISTINCT FROM n.amount OR o.booking_id IS DISTINCT FROM n.booking_id
   UNION ALL
   SELECT false, ow.partner_id, coalesce(n.status, ''),
          (abs(hashtext(coalesce(n.booking_id, n.id)::text)) & 63)::smallint,
          1, coalesce(n.amount, 0)
   FROM old_rows o JOIN new_rows n ON n.id = o.id
   JOIN public.booking_partner_owners ow ON ow.booking_id = n.booking_id
   WHERE o.status IS DISTINCT FROM n.status OR o.amount IS DISTINCT FROM n.amount OR o.booking_id IS DISTINCT FROM n.booking_id
 ) d
 GROUP BY is_global, scope_id, st, bkt
 HAVING sum(cnt) <> 0 OR sum(amt) <> 0
 ORDER BY is_global, scope_id, st, bkt
 ON CONFLICT (is_global, scope_id, status, bucket)
 DO UPDATE SET payment_count = public.operations_payment_rollup.payment_count + EXCLUDED.payment_count,
               total_amount = public.operations_payment_rollup.total_amount + EXCLUDED.total_amount;
 RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_payments_rollup_del()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM old_rows) THEN
   RETURN NULL;
 END IF;
 PERFORM pg_advisory_xact_lock(20261219, bkt)
 FROM (
   SELECT DISTINCT (abs(hashtext(coalesce(booking_id, id)::text)) & 63)::integer AS bkt
   FROM old_rows ORDER BY 1
 ) l;

 INSERT INTO public.operations_payment_rollup (is_global, scope_id, status, bucket, payment_count, total_amount)
 SELECT is_global, scope_id, st, bkt, sum(cnt)::bigint, sum(amt)
 FROM (
   SELECT true AS is_global, '00000000-0000-0000-0000-000000000000'::uuid AS scope_id,
          coalesce(p.status, '') AS st,
          (abs(hashtext(coalesce(p.booking_id, p.id)::text)) & 63)::smallint AS bkt,
          -1 AS cnt, -coalesce(p.amount, 0) AS amt
   FROM old_rows p
   UNION ALL
   SELECT false, ow.partner_id, coalesce(p.status, ''),
          (abs(hashtext(coalesce(p.booking_id, p.id)::text)) & 63)::smallint,
          -1, -coalesce(p.amount, 0)
   FROM old_rows p
   JOIN public.booking_partner_owners ow ON ow.booking_id = p.booking_id
 ) d
 GROUP BY is_global, scope_id, st, bkt
 ORDER BY is_global, scope_id, st, bkt
 ON CONFLICT (is_global, scope_id, status, bucket)
 DO UPDATE SET payment_count = public.operations_payment_rollup.payment_count + EXCLUDED.payment_count,
               total_amount = public.operations_payment_rollup.total_amount + EXCLUDED.total_amount;
 RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_accommodations_partner_upd()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
 IF EXISTS (
   SELECT 1 FROM old_rows o JOIN new_rows n ON n.id = o.id WHERE o.partner_id IS DISTINCT FROM n.partner_id
 ) THEN
   PERFORM public.rebuild_operations_rollups();
 END IF;
 RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_bookings_rollup_ins ON public.bookings;
CREATE TRIGGER trg_bookings_rollup_ins
 AFTER INSERT ON public.bookings
 REFERENCING NEW TABLE AS new_rows
 FOR EACH STATEMENT EXECUTE FUNCTION public.trg_bookings_rollup_ins();

DROP TRIGGER IF EXISTS trg_bookings_rollup_upd ON public.bookings;
CREATE TRIGGER trg_bookings_rollup_upd
 AFTER UPDATE ON public.bookings
 REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
 FOR EACH STATEMENT EXECUTE FUNCTION public.trg_bookings_rollup_upd();

DROP TRIGGER IF EXISTS trg_bookings_rollup_del ON public.bookings;
CREATE TRIGGER trg_bookings_rollup_del
 AFTER DELETE ON public.bookings
 REFERENCING OLD TABLE AS old_rows
 FOR EACH STATEMENT EXECUTE FUNCTION public.trg_bookings_rollup_del();

DROP TRIGGER IF EXISTS trg_bookings_rollup_trunc ON public.bookings;
CREATE TRIGGER trg_bookings_rollup_trunc
 AFTER TRUNCATE ON public.bookings
 FOR EACH STATEMENT EXECUTE FUNCTION public.trg_operations_truncate_rebuild();

DROP TRIGGER IF EXISTS trg_booking_details_rollup_ins ON public.booking_details;
CREATE TRIGGER trg_booking_details_rollup_ins
 AFTER INSERT ON public.booking_details
 REFERENCING NEW TABLE AS new_rows
 FOR EACH STATEMENT EXECUTE FUNCTION public.trg_booking_details_rollup_ins();

DROP TRIGGER IF EXISTS trg_booking_details_rollup_upd ON public.booking_details;
CREATE TRIGGER trg_booking_details_rollup_upd
 AFTER UPDATE ON public.booking_details
 REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
 FOR EACH STATEMENT EXECUTE FUNCTION public.trg_booking_details_rollup_upd();

DROP TRIGGER IF EXISTS trg_booking_details_rollup_del ON public.booking_details;
CREATE TRIGGER trg_booking_details_rollup_del
 AFTER DELETE ON public.booking_details
 REFERENCING OLD TABLE AS old_rows
 FOR EACH STATEMENT EXECUTE FUNCTION public.trg_booking_details_rollup_del();

DROP TRIGGER IF EXISTS trg_booking_details_rollup_trunc ON public.booking_details;
CREATE TRIGGER trg_booking_details_rollup_trunc
 AFTER TRUNCATE ON public.booking_details
 FOR EACH STATEMENT EXECUTE FUNCTION public.trg_operations_truncate_rebuild();

DROP TRIGGER IF EXISTS trg_payments_rollup_ins ON public.payments;
CREATE TRIGGER trg_payments_rollup_ins
 AFTER INSERT ON public.payments
 REFERENCING NEW TABLE AS new_rows
 FOR EACH STATEMENT EXECUTE FUNCTION public.trg_payments_rollup_ins();

DROP TRIGGER IF EXISTS trg_payments_rollup_upd ON public.payments;
CREATE TRIGGER trg_payments_rollup_upd
 AFTER UPDATE ON public.payments
 REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
 FOR EACH STATEMENT EXECUTE FUNCTION public.trg_payments_rollup_upd();

DROP TRIGGER IF EXISTS trg_payments_rollup_del ON public.payments;
CREATE TRIGGER trg_payments_rollup_del
 AFTER DELETE ON public.payments
 REFERENCING OLD TABLE AS old_rows
 FOR EACH STATEMENT EXECUTE FUNCTION public.trg_payments_rollup_del();

DROP TRIGGER IF EXISTS trg_payments_rollup_trunc ON public.payments;
CREATE TRIGGER trg_payments_rollup_trunc
 AFTER TRUNCATE ON public.payments
 FOR EACH STATEMENT EXECUTE FUNCTION public.trg_operations_truncate_rebuild();

DROP TRIGGER IF EXISTS trg_accommodations_partner_upd ON public.accommodations;
CREATE TRIGGER trg_accommodations_partner_upd
 AFTER UPDATE ON public.accommodations
 REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
 FOR EACH STATEMENT EXECUTE FUNCTION public.trg_accommodations_partner_upd();

SELECT public.rebuild_operations_rollups();

COMMIT;
