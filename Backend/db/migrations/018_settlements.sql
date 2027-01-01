BEGIN;
CREATE TABLE public.partner_settlements (
    id uuid PRIMARY KEY,
    partner_id uuid NOT NULL REFERENCES public.users(id),
    month_start date NOT NULL CHECK (extract(day FROM month_start) = 1),
    detail_count integer NOT NULL CHECK (detail_count > 0),
    gross numeric(24,0) NOT NULL,
    refunds numeric(24,0) NOT NULL CHECK (refunds >= 0 AND refunds < gross),
    commission_percent numeric(7,4) NOT NULL CHECK (commission_percent BETWEEN 0 AND 100),
    commission numeric(24,0) NOT NULL CHECK (commission = round((gross - refunds) * commission_percent / 100)),
    payout numeric(24,0) NOT NULL CHECK (payout > 0 AND payout = gross - refunds - commission),
    transfer_reference varchar(128) NOT NULL CHECK (btrim(transfer_reference) <> ''),
    proof_url varchar(2048) NOT NULL CHECK (proof_url LIKE 'https://%'),
    recorded_by uuid NOT NULL REFERENCES public.users(id),
    recorded_at timestamptz NOT NULL,
    UNIQUE (month_start, partner_id)
);
CREATE UNIQUE INDEX uq_partner_transfer ON public.partner_settlements (lower(transfer_reference));
CREATE INDEX ix_settlement_checkout ON public.booking_details(check_out_date, booking_id);
CREATE TRIGGER immutable_partner_settlements BEFORE UPDATE OR DELETE ON public.partner_settlements
    FOR EACH ROW EXECUTE FUNCTION public.reject_payment_history_mutation();
COMMIT;
