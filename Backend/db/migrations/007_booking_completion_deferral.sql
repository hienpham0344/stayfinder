-- L1 Option B: partner may defer auto-completion (bounded by the application to original cutoff + 24h).
BEGIN;
ALTER TABLE public.bookings
 ADD COLUMN completion_deferred_until timestamptz,
 ADD COLUMN completion_deferred_at timestamptz,
 ADD COLUMN completion_deferred_by uuid REFERENCES public.users(id),
 ADD COLUMN completion_deferral_reason varchar(500),
 ADD CONSTRAINT ck_bookings_completion_deferral_all_or_none CHECK (
   (completion_deferred_until IS NULL AND completion_deferred_at IS NULL
    AND completion_deferred_by IS NULL AND completion_deferral_reason IS NULL)
   OR (completion_deferred_until IS NOT NULL AND completion_deferred_at IS NOT NULL
    AND completion_deferred_by IS NOT NULL AND completion_deferral_reason IS NOT NULL
    AND btrim(completion_deferral_reason) <> '')),
 ADD CONSTRAINT ck_bookings_completion_deferral_order CHECK (
   completion_deferred_until IS NULL OR (isfinite(completion_deferred_until) AND completion_deferred_until > completion_deferred_at));
COMMIT;
