BEGIN;
CREATE TABLE support_cases (
    id uuid PRIMARY KEY,
    requester_id uuid NOT NULL REFERENCES users(id),
    kind text NOT NULL CHECK (kind IN ('HELP','DISPUTE','REVIEW','PROPERTY')),
    subject varchar(200) NOT NULL CHECK (btrim(subject) <> ''),
    booking_id uuid REFERENCES bookings(id),
    target_id uuid,
    status text NOT NULL CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED','REJECTED')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK (kind <> 'DISPUTE' OR booking_id IS NOT NULL),
    CHECK ((kind IN ('REVIEW','PROPERTY')) = (target_id IS NOT NULL))
);
CREATE INDEX support_queue ON support_cases(updated_at DESC,id DESC);
CREATE INDEX support_history ON support_cases(requester_id,updated_at DESC,id DESC);

CREATE TABLE support_messages (
    id uuid PRIMARY KEY,
    case_id uuid NOT NULL REFERENCES support_cases(id),
    sequence_no bigint GENERATED ALWAYS AS IDENTITY,
    author_id uuid NOT NULL REFERENCES users(id),
    is_admin boolean NOT NULL,
    body varchar(4000) NOT NULL CHECK (btrim(body) <> ''),
    evidence_url varchar(2048),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    status text NOT NULL CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED','REJECTED')),
    UNIQUE(case_id, sequence_no)
);
REVOKE ALL ON support_cases, support_messages FROM PUBLIC;
COMMIT;
