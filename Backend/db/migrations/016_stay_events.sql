CREATE TABLE public.stay_events (
    id uuid PRIMARY KEY,
    booking_id uuid NOT NULL REFERENCES public.bookings(id),
    detail_id uuid NOT NULL REFERENCES public.booking_details(id),
    actor_id uuid NOT NULL REFERENCES public.users(id),
    action varchar(16) NOT NULL CHECK (action IN ('CANCEL','INCIDENT','IN','OUT','ABSENT')),
    note varchar(500),
    refund_amount numeric(19,0) NOT NULL CHECK (refund_amount >= 0),
    created_at timestamptz NOT NULL,
    UNIQUE (detail_id, action)
);
CREATE INDEX ix_stay_events_latest ON public.stay_events (created_at DESC, id DESC);
CREATE INDEX ix_stay_events_booking ON public.stay_events (booking_id, created_at DESC);

-- Each partial obligation gets its own immutable case, even after a prior refund settled.
-- Preserve transfer identity for the existing reconciliation conflict checks.
DROP INDEX public.uq_payment_anomalies_transfer_reason;
CREATE UNIQUE INDEX uq_payment_anomalies_transfer_reason
 ON public.payment_anomalies (transfer_id, coalesce(case_reason, reason))
 WHERE transfer_id IS NOT NULL AND case_reason IS DISTINCT FROM 'BOOKING_STAY_REFUND';
ALTER TABLE public.payment_anomalies DROP CONSTRAINT ck_payment_anomalies_case;
ALTER TABLE public.payment_anomalies ADD CONSTRAINT ck_payment_anomalies_case CHECK (
   (transfer_id IS NULL AND case_reason IS NULL AND case_status = 'LEGACY_REVIEW' AND refund_due_amount IS NULL)
   OR (case_reason IS NOT NULL
       AND (transfer_id IS NOT NULL
            OR (case_reason IN ('BOOKING_CANCELLED_REFUND','BOOKING_STAY_REFUND') AND booking_id IS NOT NULL AND payment_id IS NOT NULL))
       AND case_reason IN (
           'LATE_PAYMENT','UNDERPAID','OVERPAID','BOOKING_CONFIRMATION_BLOCKED',
           'UNMATCHED','DUPLICATE_PAYMENT','TRANSACTION_REUSED','IDENTITY_CONFLICT',
           'BOOKING_CANCELLED_REFUND','BOOKING_STAY_REFUND')
       AND case_status IN (
           'OPEN','REFUND_PENDING','REFUNDED','APPLIED_TO_PAYMENT','RESOLVED_MANUAL','DISMISSED')));

CREATE TABLE public.stay_refund_allocations (
    booking_id uuid NOT NULL REFERENCES public.bookings(id),
    detail_id uuid NOT NULL REFERENCES public.booking_details(id),
    reason text NOT NULL,
    payment_id uuid NOT NULL REFERENCES public.payments(id),
    anomaly_id uuid NOT NULL UNIQUE,
    amount numeric(19,0) NOT NULL CHECK (amount > 0),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (booking_id, detail_id, reason, payment_id),
    FOREIGN KEY (anomaly_id, amount) REFERENCES public.payment_anomalies(id, refund_due_amount)
);
REVOKE ALL ON public.stay_events, public.stay_refund_allocations FROM PUBLIC;
