BEGIN;
CREATE TABLE public.booking_change_holds (
 id uuid PRIMARY KEY, booking_id uuid NOT NULL REFERENCES bookings(id),
 detail_id uuid NOT NULL REFERENCES booking_details(id), room_id uuid NOT NULL REFERENCES room(id),
 snapshot_id uuid NOT NULL REFERENCES room_snapshot(id),
 check_in date NOT NULL, check_out date NOT NULL CHECK (check_out>check_in),
 original_start date NOT NULL, original_end date NOT NULL, original_snapshot_id uuid NOT NULL REFERENCES room_snapshot(id),
 delta numeric(19,0) NOT NULL, subtotal numeric(19,0) NOT NULL CHECK (subtotal>0),
 expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL,
 status text NOT NULL CHECK(status IN ('PENDING','REFUND_PENDING','APPLIED','EXPIRED')),
 payment_id uuid UNIQUE REFERENCES payments(id), applied_at timestamptz
);
CREATE UNIQUE INDEX one_open_booking_change ON booking_change_holds(booking_id) WHERE status IN ('PENDING','REFUND_PENDING');
CREATE INDEX change_inventory ON booking_change_holds(room_id,check_in,check_out,expires_at) WHERE status IN ('PENDING','REFUND_PENDING');
CREATE TABLE booking_change_refunds (
 change_id uuid REFERENCES booking_change_holds(id), anomaly_id uuid PRIMARY KEY REFERENCES payment_anomalies(id)
);
REVOKE ALL ON booking_change_holds,booking_change_refunds FROM PUBLIC;
COMMIT;
