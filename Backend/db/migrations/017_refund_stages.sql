BEGIN;
-- Existing pending requests still need approval and proof of transfer.
ALTER TABLE public.payment_refunds
 DROP CONSTRAINT payment_refunds_status_check,
 DROP CONSTRAINT ck_payment_refunds_settlement,
 ALTER COLUMN status TYPE varchar(24);

UPDATE public.payment_refunds SET status = 'REQUESTED' WHERE status = 'PENDING';

ALTER TABLE public.payment_refunds
 ADD CONSTRAINT payment_refunds_status_check CHECK (
   status IN ('REQUESTED', 'APPROVED', 'TRANSFER_RECORDED', 'SUCCEEDED', 'FAILED')),
 ADD CONSTRAINT ck_payment_refunds_settlement CHECK (
   (status IN ('TRANSFER_RECORDED', 'SUCCEEDED')
      AND refund_reference IS NOT NULL AND btrim(refund_reference) <> ''
      AND (settled_at IS NOT NULL) = (status = 'SUCCEEDED'))
   OR (status IN ('REQUESTED', 'APPROVED', 'FAILED')
      AND refund_reference IS NULL AND settled_at IS NULL));
COMMIT;
