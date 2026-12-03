-- M1: lease / retry / quarantine state for the booking lifecycle scheduler (expire + complete).
BEGIN;
ALTER TABLE public.bookings
 ADD COLUMN lifecycle_retry_count integer NOT NULL DEFAULT 0,
 ADD COLUMN lifecycle_next_retry_at timestamptz,
 ADD COLUMN lifecycle_last_error varchar(64),
 ADD COLUMN lifecycle_quarantined_at timestamptz,
 ADD COLUMN lifecycle_claim_token uuid,
 ADD COLUMN lifecycle_claim_until timestamptz,
 ADD CONSTRAINT ck_bookings_lifecycle_retry_count CHECK (lifecycle_retry_count >= 0),
 ADD CONSTRAINT ck_bookings_lifecycle_claim CHECK ((lifecycle_claim_token IS NULL) = (lifecycle_claim_until IS NULL));

-- Due-order indexes matching the claim query ordering (quarantined rows are excluded).
CREATE INDEX ix_bookings_lifecycle_expiry
 ON public.bookings ((COALESCE(lifecycle_next_retry_at, expires_at)), id)
 WHERE status = 'pending' AND lifecycle_quarantined_at IS NULL;
CREATE INDEX ix_bookings_lifecycle_completion
 ON public.bookings ((COALESCE(lifecycle_next_retry_at, created_at)), id)
 WHERE status = 'confirmed' AND lifecycle_quarantined_at IS NULL;
CREATE INDEX ix_bookings_lifecycle_quarantined
 ON public.bookings (lifecycle_quarantined_at DESC, id DESC)
 WHERE lifecycle_quarantined_at IS NOT NULL;

-- Any status transition (e.g. SePay pending -> confirmed) clears retry/lease/quarantine metadata atomically.
CREATE FUNCTION public.bookings_reset_lifecycle_on_status_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.lifecycle_retry_count := 0;
 NEW.lifecycle_next_retry_at := NULL;
 NEW.lifecycle_last_error := NULL;
 NEW.lifecycle_quarantined_at := NULL;
 NEW.lifecycle_claim_token := NULL;
 NEW.lifecycle_claim_until := NULL;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_bookings_reset_lifecycle BEFORE UPDATE OF status ON public.bookings
 FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status)
 EXECUTE FUNCTION public.bookings_reset_lifecycle_on_status_change();
COMMIT;
