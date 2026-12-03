-- H1: immutable incoming-transfer ledger, reconciliation projection, refund/case workflow, poller state.
BEGIN;
ALTER TABLE public.payment_anomalies ALTER COLUMN transaction_id TYPE varchar(255);

CREATE FUNCTION public.reject_payment_history_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '55000';
END $$;

CREATE TABLE public.payment_incoming_transfers (
 id uuid PRIMARY KEY,
 provider varchar(24) NOT NULL CHECK (provider = 'SEPAY'),
 provider_scope varchar(100) NOT NULL,
 provider_tx_id varchar(128) NOT NULL,
 source_tx_id varchar(128) NOT NULL,
 payment_code varchar(255),
 reference_code varchar(255),
 bank_brand varchar(80),
 account_number varchar(100),
 sub_account varchar(255),
 amount numeric(19,0) NOT NULL CHECK (amount > 0),
 currency varchar(3) NOT NULL CHECK (currency = 'VND'),
 transfer_type varchar(8) NOT NULL CHECK (transfer_type = 'IN'),
 occurred_at timestamptz,
 source varchar(24) NOT NULL CHECK (source IN ('WEBHOOK','RECONCILIATION_POLL')),
 payload_hash varchar(64) NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL,
 CONSTRAINT uq_incoming_transfers_provider_tx UNIQUE (provider, provider_scope, provider_tx_id),
 CONSTRAINT uq_incoming_transfers_provider_id UNIQUE (provider, provider_scope, id)
);
CREATE INDEX ix_incoming_transfers_created ON public.payment_incoming_transfers (created_at DESC, id DESC);
CREATE INDEX ix_incoming_transfers_reference ON public.payment_incoming_transfers (provider_scope, reference_code)
 WHERE reference_code IS NOT NULL;

CREATE TABLE public.payment_transfer_observations (
 id uuid PRIMARY KEY,
 transfer_id uuid NOT NULL,
 provider varchar(24) NOT NULL,
 provider_scope varchar(100) NOT NULL,
 source varchar(24) NOT NULL CHECK (source IN ('WEBHOOK','RECONCILIATION_POLL')),
 source_tx_id varchar(128) NOT NULL,
 payload_hash varchar(64) NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
 facts_json jsonb NOT NULL CHECK (jsonb_typeof(facts_json) = 'object'),
 identity_conflict boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL,
 CONSTRAINT fk_transfer_observations_transfer FOREIGN KEY (provider, provider_scope, transfer_id)
   REFERENCES public.payment_incoming_transfers (provider, provider_scope, id),
 CONSTRAINT uq_transfer_observations_payload UNIQUE (provider, provider_scope, source, source_tx_id, payload_hash)
);
CREATE INDEX ix_transfer_observations_transfer ON public.payment_transfer_observations (transfer_id, created_at DESC);

CREATE TABLE public.payment_transfer_reconciliation (
 transfer_id uuid PRIMARY KEY REFERENCES public.payment_incoming_transfers(id),
 disposition varchar(16) NOT NULL CHECK (disposition IN ('RECORDED','APPLIED','EXCEPTION','DUPLICATE')),
 identity_verified boolean NOT NULL,
 identity_conflict boolean NOT NULL DEFAULT false,
 matched_payment_id uuid REFERENCES public.payments(id),
 applied_amount numeric(19,0) NOT NULL DEFAULT 0 CHECK (applied_amount >= 0),
 duplicate_of uuid REFERENCES public.payment_incoming_transfers(id),
 attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
 next_attempt_at timestamptz NOT NULL,
 updated_at timestamptz NOT NULL,
 CONSTRAINT ck_transfer_reconciliation_applied CHECK (
   (disposition = 'APPLIED' AND matched_payment_id IS NOT NULL AND applied_amount > 0)
   OR (disposition <> 'APPLIED' AND applied_amount = 0)),
 CONSTRAINT ck_transfer_reconciliation_duplicate CHECK ((disposition = 'DUPLICATE') = (duplicate_of IS NOT NULL)),
 CONSTRAINT ck_transfer_reconciliation_not_self CHECK (duplicate_of IS NULL OR duplicate_of <> transfer_id)
);
CREATE INDEX ix_transfer_reconciliation_pending ON public.payment_transfer_reconciliation (next_attempt_at, transfer_id)
 WHERE disposition = 'RECORDED';
CREATE UNIQUE INDEX uq_transfer_applied_payment ON public.payment_transfer_reconciliation (matched_payment_id)
 WHERE disposition = 'APPLIED';
CREATE INDEX ix_transfer_reconciliation_duplicate_of ON public.payment_transfer_reconciliation (duplicate_of)
 WHERE duplicate_of IS NOT NULL;

-- Existing anomaly table becomes the case workflow; legacy rows stay LEGACY_REVIEW with no refund obligation.
ALTER TABLE public.payment_anomalies
 ADD COLUMN transfer_id uuid,
 ADD COLUMN case_reason varchar(48),
 ADD COLUMN case_status varchar(24) NOT NULL DEFAULT 'LEGACY_REVIEW',
 ADD COLUMN refund_due_amount numeric(19,0),
 ADD COLUMN version bigint NOT NULL DEFAULT 0,
 ADD CONSTRAINT fk_payment_anomalies_transfer FOREIGN KEY (transfer_id) REFERENCES public.payment_incoming_transfers(id),
 ADD CONSTRAINT uq_payment_anomalies_transfer UNIQUE (transfer_id),
 ADD CONSTRAINT uq_payment_anomalies_id_refund_due UNIQUE (id, refund_due_amount),
 ADD CONSTRAINT ck_payment_anomalies_refund_due CHECK (refund_due_amount IS NULL OR refund_due_amount > 0),
 ADD CONSTRAINT ck_payment_anomalies_version CHECK (version >= 0),
 ADD CONSTRAINT ck_payment_anomalies_case CHECK (
   (transfer_id IS NULL AND case_reason IS NULL AND case_status = 'LEGACY_REVIEW' AND refund_due_amount IS NULL)
   OR (transfer_id IS NOT NULL AND case_reason IS NOT NULL AND case_status IN
       ('OPEN','REFUND_PENDING','REFUNDED','APPLIED_TO_PAYMENT','RESOLVED_MANUAL','DISMISSED'))),
 ADD CONSTRAINT ck_payment_anomalies_refund_status CHECK (
   case_status NOT IN ('REFUND_PENDING','REFUNDED') OR refund_due_amount IS NOT NULL);
CREATE INDEX ix_payment_anomalies_open ON public.payment_anomalies (case_status, created_at DESC, id DESC)
 WHERE case_status IN ('OPEN','REFUND_PENDING');

CREATE TABLE public.payment_refunds (
 id uuid PRIMARY KEY,
 anomaly_id uuid NOT NULL UNIQUE,
 amount numeric(19,0) NOT NULL CHECK (amount > 0),
 status varchar(12) NOT NULL CHECK (status IN ('PENDING','SUCCEEDED','FAILED')),
 requested_by uuid NOT NULL REFERENCES public.users(id),
 refund_reference varchar(128),
 settled_at timestamptz,
 version bigint NOT NULL DEFAULT 0 CHECK (version >= 0),
 created_at timestamptz NOT NULL,
 updated_at timestamptz NOT NULL,
 CONSTRAINT fk_payment_refunds_anomaly_amount FOREIGN KEY (anomaly_id, amount)
   REFERENCES public.payment_anomalies (id, refund_due_amount),
 CONSTRAINT ck_payment_refunds_settlement CHECK (
   (status = 'SUCCEEDED' AND refund_reference IS NOT NULL AND btrim(refund_reference) <> '' AND settled_at IS NOT NULL)
   OR (status <> 'SUCCEEDED' AND refund_reference IS NULL AND settled_at IS NULL))
);
CREATE INDEX ix_payment_refunds_status_created ON public.payment_refunds (status, created_at DESC, id DESC);
CREATE UNIQUE INDEX uq_payment_refunds_reference ON public.payment_refunds (refund_reference)
 WHERE refund_reference IS NOT NULL;

CREATE TABLE public.payment_case_events (
 id uuid PRIMARY KEY,
 transfer_id uuid NOT NULL REFERENCES public.payment_incoming_transfers(id),
 anomaly_id uuid REFERENCES public.payment_anomalies(id),
 refund_id uuid REFERENCES public.payment_refunds(id),
 actor_id uuid REFERENCES public.users(id),
 action varchar(48) NOT NULL,
 previous_status varchar(24),
 new_status varchar(24),
 resolution_note varchar(1000),
 evidence_reference varchar(255),
 related_transfer_id uuid REFERENCES public.payment_incoming_transfers(id),
 payment_id uuid REFERENCES public.payments(id),
 refund_reference varchar(128),
 request_id uuid UNIQUE,
 request_hash varchar(64),
 created_at timestamptz NOT NULL,
 CONSTRAINT ck_payment_case_events_request CHECK ((request_id IS NULL) = (request_hash IS NULL)),
 CONSTRAINT ck_payment_case_events_admin_command CHECK (
   request_id IS NULL OR (actor_id IS NOT NULL AND resolution_note IS NOT NULL AND btrim(resolution_note) <> ''))
);
CREATE INDEX ix_payment_case_events_transfer ON public.payment_case_events (transfer_id, created_at DESC, id DESC);
CREATE INDEX ix_payment_case_events_anomaly ON public.payment_case_events (anomaly_id, created_at DESC, id DESC)
 WHERE anomaly_id IS NOT NULL;

CREATE TABLE public.payment_reconciliation_state (
 provider_scope varchar(100) PRIMARY KEY,
 watermark_at timestamptz NOT NULL,
 lease_owner uuid,
 lease_until timestamptz,
 fence bigint NOT NULL DEFAULT 0 CHECK (fence >= 0),
 failure_count integer NOT NULL DEFAULT 0 CHECK (failure_count >= 0),
 next_attempt_at timestamptz NOT NULL,
 next_request_at timestamptz NOT NULL,
 CONSTRAINT ck_payment_reconciliation_state_lease CHECK ((lease_owner IS NULL) = (lease_until IS NULL))
);

CREATE TABLE public.payment_reconciliation_runs (
 id uuid PRIMARY KEY,
 provider_scope varchar(100) NOT NULL REFERENCES public.payment_reconciliation_state(provider_scope),
 requested_by uuid REFERENCES public.users(id),
 request_hash varchar(64),
 status varchar(12) NOT NULL CHECK (status IN ('QUEUED','RUNNING','SUCCEEDED','FAILED')),
 window_from timestamptz NOT NULL,
 window_to timestamptz NOT NULL,
 advances_watermark boolean NOT NULL,
 run_fence bigint CHECK (run_fence >= 0),
 seen_count integer NOT NULL DEFAULT 0 CHECK (seen_count >= 0),
 last_error_code varchar(64),
 created_at timestamptz NOT NULL,
 finished_at timestamptz,
 CONSTRAINT ck_payment_reconciliation_runs_window CHECK (window_from < window_to),
 CONSTRAINT ck_payment_reconciliation_runs_fence CHECK (
   (status = 'QUEUED' AND run_fence IS NULL) OR (status <> 'QUEUED' AND (run_fence IS NOT NULL OR status = 'FAILED'))),
 CONSTRAINT ck_payment_reconciliation_runs_finished CHECK ((status IN ('SUCCEEDED','FAILED')) = (finished_at IS NOT NULL))
);
CREATE UNIQUE INDEX uq_payment_reconciliation_active_run ON public.payment_reconciliation_runs (provider_scope)
 WHERE status IN ('QUEUED','RUNNING');
CREATE INDEX ix_payment_reconciliation_runs_created ON public.payment_reconciliation_runs (created_at DESC, id DESC);

-- Append-only evidence tables.
CREATE TRIGGER trg_incoming_transfers_immutable BEFORE UPDATE OR DELETE ON public.payment_incoming_transfers
 FOR EACH ROW EXECUTE FUNCTION public.reject_payment_history_mutation();
CREATE TRIGGER trg_transfer_observations_immutable BEFORE UPDATE OR DELETE ON public.payment_transfer_observations
 FOR EACH ROW EXECUTE FUNCTION public.reject_payment_history_mutation();
CREATE TRIGGER trg_payment_case_events_immutable BEFORE UPDATE OR DELETE ON public.payment_case_events
 FOR EACH ROW EXECUTE FUNCTION public.reject_payment_history_mutation();
REVOKE UPDATE, DELETE, TRUNCATE ON public.payment_incoming_transfers, public.payment_transfer_observations,
 public.payment_case_events FROM PUBLIC;
COMMIT;
