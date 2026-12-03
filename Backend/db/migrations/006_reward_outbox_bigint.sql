-- M2: BIGINT reward points (capped at Number.MAX_SAFE_INTEGER) + transactional reward outbox.
-- No historical COMPLETED bookings are backfilled here (policy decision; see audit script).
BEGIN;
UPDATE public.users SET loyalty_points = 0 WHERE loyalty_points IS NULL;
DO $$ BEGIN
 IF EXISTS (
  SELECT 1 FROM public.users u
  LEFT JOIN (SELECT user_id, sum(delta) AS balance FROM public.reward_ledger GROUP BY user_id) l ON l.user_id = u.id
  WHERE u.loyalty_points <> coalesce(l.balance, 0)
 ) THEN
  RAISE EXCEPTION 'Reconcile reward ledger and account balances before migrating';
 END IF;
 IF EXISTS (SELECT 1 FROM public.reward_ledger WHERE delta NOT BETWEEN -9007199254740991 AND 9007199254740991) THEN
  RAISE EXCEPTION 'Reward ledger delta exceeds the points cap';
 END IF;
END $$;

ALTER TABLE public.users
 ALTER COLUMN loyalty_points TYPE bigint,
 ALTER COLUMN loyalty_points SET DEFAULT 0,
 ALTER COLUMN loyalty_points SET NOT NULL,
 ADD CONSTRAINT ck_users_loyalty_points_range CHECK (loyalty_points BETWEEN 0 AND 9007199254740991);
ALTER TABLE public.reward_ledger
 ALTER COLUMN balance_after TYPE bigint,
 ADD CONSTRAINT ck_reward_ledger_balance_cap CHECK (balance_after <= 9007199254740991),
 ADD CONSTRAINT ck_reward_ledger_delta_cap CHECK (delta BETWEEN -9007199254740991 AND 9007199254740991);

CREATE TABLE public.booking_reward_outbox (
 booking_id uuid PRIMARY KEY REFERENCES public.bookings(id),
 user_id uuid NOT NULL REFERENCES public.users(id),
 paid_amount numeric(19,0) NOT NULL CHECK (paid_amount >= 0),
 earn_vnd_per_point bigint NOT NULL CHECK (earn_vnd_per_point BETWEEN 1 AND 9007199254740991),
 status varchar(16) NOT NULL DEFAULT 'PENDING',
 retry_count integer NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
 next_retry_at timestamptz,
 claim_token uuid,
 claim_until timestamptz,
 last_error varchar(64),
 quarantined_at timestamptz,
 created_at timestamptz NOT NULL,
 processed_at timestamptz,
 CONSTRAINT ck_booking_reward_outbox_status CHECK (status IN ('PENDING','DONE','QUARANTINED')),
 CONSTRAINT ck_booking_reward_outbox_claim CHECK ((claim_token IS NULL) = (claim_until IS NULL)),
 CONSTRAINT ck_booking_reward_outbox_done CHECK ((status = 'DONE') = (processed_at IS NOT NULL)),
 CONSTRAINT ck_booking_reward_outbox_quarantine CHECK ((status = 'QUARANTINED') = (quarantined_at IS NOT NULL))
);
CREATE INDEX ix_booking_reward_outbox_due
 ON public.booking_reward_outbox ((COALESCE(next_retry_at, created_at)), booking_id) WHERE status = 'PENDING';
CREATE INDEX ix_booking_reward_outbox_quarantined
 ON public.booking_reward_outbox (quarantined_at DESC, booking_id DESC) WHERE status = 'QUARANTINED';
CREATE INDEX ix_booking_reward_outbox_user ON public.booking_reward_outbox (user_id);
COMMIT;
