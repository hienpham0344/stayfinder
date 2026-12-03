-- M4: booking data invariants + physical-room overlap protection.
-- Run Backend/db/audits/booking_hardening.sql first; any dirty row makes this transaction fail atomically.
-- Requires the btree_gist extension (CREATE privilege / Supabase extensions allow-list).
BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------------------------------------------------------------- bookings
ALTER TABLE public.bookings
 ALTER COLUMN user_id SET NOT NULL,
 ALTER COLUMN status SET NOT NULL,
 ALTER COLUMN created_at SET NOT NULL,
 ALTER COLUMN subtotal SET NOT NULL,
 ALTER COLUMN discount_amount SET NOT NULL,
 ALTER COLUMN total_price SET NOT NULL;
ALTER TABLE public.bookings
 ADD CONSTRAINT ck_bookings_status CHECK (status IN ('pending','confirmed','cancelled','completed')),
 ADD CONSTRAINT ck_bookings_subtotal_range CHECK (subtotal BETWEEN 0 AND 9223372036854775807),
 ADD CONSTRAINT ck_bookings_discount_range CHECK (discount_amount BETWEEN 0 AND subtotal),
 ADD CONSTRAINT ck_bookings_total_price CHECK (total_price = subtotal - discount_amount),
 ADD CONSTRAINT ck_bookings_total_positive CHECK (status = 'cancelled' OR total_price > 0),
 ADD CONSTRAINT ck_bookings_created_finite CHECK (isfinite(created_at)),
 ADD CONSTRAINT ck_bookings_pending_expiry CHECK (status <> 'pending' OR expires_at IS NOT NULL),
 ADD CONSTRAINT ck_bookings_expiry_after_creation CHECK (expires_at IS NULL OR (isfinite(expires_at) AND expires_at > created_at));

-- ---------------------------------------------------------- room / snapshot
ALTER TABLE public.room ADD CONSTRAINT ck_room_capacity CHECK (capacity BETWEEN 1 AND 100);
ALTER TABLE public.room_snapshot ALTER COLUMN room_id SET NOT NULL;
ALTER TABLE public.room_snapshot ADD CONSTRAINT uq_room_snapshot_id_room UNIQUE (id, room_id);

-- ---------------------------------------------------------- booking_details
ALTER TABLE public.booking_details
 ALTER COLUMN booking_id SET NOT NULL,
 ALTER COLUMN accommodation_snapshot_id SET NOT NULL,
 ALTER COLUMN room_snapshot_id SET NOT NULL,
 ALTER COLUMN check_in_date SET NOT NULL,
 ALTER COLUMN check_out_date SET NOT NULL,
 ALTER COLUMN quantity SET NOT NULL,
 ALTER COLUMN guests SET NOT NULL,
 ALTER COLUMN subtotal SET NOT NULL;
ALTER TABLE public.booking_details
 ADD CONSTRAINT ck_booking_details_dates CHECK (isfinite(check_in_date) AND isfinite(check_out_date)
                                                AND check_out_date - check_in_date BETWEEN 1 AND 365),
 ADD CONSTRAINT ck_booking_details_quantity CHECK (quantity = 1),
 ADD CONSTRAINT ck_booking_details_guests CHECK (guests BETWEEN 1 AND 100),
 ADD CONSTRAINT ck_booking_details_subtotal CHECK (subtotal BETWEEN 0 AND 9223372036854775807);

-- DB-managed columns (never written by the application).
ALTER TABLE public.booking_details ADD COLUMN physical_room_id uuid, ADD COLUMN claim_window tstzrange;

CREATE FUNCTION public.booking_claim_window(p_status varchar, p_created_at timestamptz, p_expires_at timestamptz)
RETURNS tstzrange LANGUAGE sql IMMUTABLE AS $$
 SELECT CASE p_status
   WHEN 'pending'   THEN tstzrange(p_created_at, p_expires_at, '[)')
   WHEN 'confirmed' THEN tstzrange(p_created_at, NULL, '[)')
   ELSE 'empty'::tstzrange
 END
$$;

-- Backfill before any trigger exists.
UPDATE public.booking_details d
   SET physical_room_id = rs.room_id,
       claim_window = public.booking_claim_window(b.status, b.created_at, b.expires_at)
  FROM public.room_snapshot rs, public.bookings b
 WHERE rs.id = d.room_snapshot_id AND b.id = d.booking_id;

ALTER TABLE public.booking_details
 ALTER COLUMN physical_room_id SET NOT NULL,
 ALTER COLUMN claim_window SET NOT NULL,
 ADD CONSTRAINT fk_booking_details_snapshot_room FOREIGN KEY (room_snapshot_id, physical_room_id)
     REFERENCES public.room_snapshot (id, room_id);

-- ------------------------------------------------------------- triggers
-- booking_details INSERT: lock parent first (FOR NO KEY UPDATE conflicts with UPDATE bookings SET status/expires_at,
-- so a parent transition can never slip past an uncommitted detail), then derive the DB-managed columns.
CREATE FUNCTION public.booking_details_before_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b record; v_room uuid;
BEGIN
 SELECT status, created_at, expires_at INTO b FROM public.bookings WHERE id = NEW.booking_id FOR NO KEY UPDATE;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'booking % not found for booking detail', NEW.booking_id USING ERRCODE = '23503';
 END IF;
 SELECT room_id INTO v_room FROM public.room_snapshot WHERE id = NEW.room_snapshot_id;
 IF v_room IS NULL THEN
  RAISE EXCEPTION 'room snapshot % not found', NEW.room_snapshot_id USING ERRCODE = '23503';
 END IF;
 NEW.physical_room_id := v_room;
 NEW.claim_window := public.booking_claim_window(b.status, b.created_at, b.expires_at);
 RETURN NEW;
END $$;
CREATE TRIGGER trg_booking_details_before_insert BEFORE INSERT ON public.booking_details
 FOR EACH ROW EXECUTE FUNCTION public.booking_details_before_insert();

-- booking_details UPDATE: only claim_window propagation from the parent trigger (depth >= 2 + GUC).
CREATE FUNCTION public.booking_details_before_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF pg_trigger_depth() >= 2
    AND current_setting('stayfinder.booking_sync', true) = 'on'
    AND (NEW.id, NEW.booking_id, NEW.accommodation_snapshot_id, NEW.room_snapshot_id, NEW.check_in_date,
         NEW.check_out_date, NEW.quantity, NEW.guests, NEW.subtotal, NEW.physical_room_id)
        IS NOT DISTINCT FROM
        (OLD.id, OLD.booking_id, OLD.accommodation_snapshot_id, OLD.room_snapshot_id, OLD.check_in_date,
         OLD.check_out_date, OLD.quantity, OLD.guests, OLD.subtotal, OLD.physical_room_id) THEN
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'booking_details rows are immutable' USING ERRCODE = '23514';
END $$;
CREATE TRIGGER trg_booking_details_before_update BEFORE UPDATE ON public.booking_details
 FOR EACH ROW EXECUTE FUNCTION public.booking_details_before_update();

CREATE FUNCTION public.booking_details_before_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF pg_trigger_depth() >= 2 OR current_setting('stayfinder.booking_maintenance', true) = 'on' THEN
  RETURN OLD;
 END IF;
 RAISE EXCEPTION 'booking_details rows are immutable' USING ERRCODE = '23514';
END $$;
CREATE TRIGGER trg_booking_details_before_delete BEFORE DELETE ON public.booking_details
 FOR EACH ROW EXECUTE FUNCTION public.booking_details_before_delete();

-- bookings: created_at is immutable (claim_window derives from it).
CREATE FUNCTION public.bookings_reject_created_at_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'bookings.created_at is immutable' USING ERRCODE = '23514';
END $$;
CREATE TRIGGER trg_bookings_created_at_immutable BEFORE UPDATE OF created_at ON public.bookings
 FOR EACH ROW WHEN (NEW.created_at IS DISTINCT FROM OLD.created_at)
 EXECUTE FUNCTION public.bookings_reject_created_at_change();

-- bookings status/expiry -> children's claim_window (parent already locked by the triggering UPDATE).
CREATE FUNCTION public.bookings_sync_claim_window() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
  PERFORM set_config('stayfinder.booking_sync', 'on', true);
  PERFORM 1 FROM public.booking_details WHERE booking_id = NEW.id ORDER BY id FOR UPDATE;
  UPDATE public.booking_details SET claim_window = public.booking_claim_window(NEW.status, NEW.created_at, NEW.expires_at)
   WHERE booking_id = NEW.id
     AND claim_window IS DISTINCT FROM public.booking_claim_window(NEW.status, NEW.created_at, NEW.expires_at);
  PERFORM set_config('stayfinder.booking_sync', 'off', true);
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER trg_bookings_sync_claim_window AFTER UPDATE OF status, expires_at ON public.bookings
 FOR EACH ROW EXECUTE FUNCTION public.bookings_sync_claim_window();

-- room_snapshot identity is immutable.
CREATE FUNCTION public.room_snapshot_reject_identity_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'room_snapshot id/room_id are immutable' USING ERRCODE = '23514';
END $$;
CREATE TRIGGER trg_room_snapshot_identity_immutable BEFORE UPDATE OF id, room_id ON public.room_snapshot
 FOR EACH ROW WHEN (NEW.id IS DISTINCT FROM OLD.id OR NEW.room_id IS DISTINCT FROM OLD.room_id)
 EXECUTE FUNCTION public.room_snapshot_reject_identity_change();

-- One physical room cannot be claimed twice for overlapping nights while claims overlap in time.
ALTER TABLE public.booking_details ADD CONSTRAINT ex_booking_detail_room_stay_claim
 EXCLUDE USING gist (
   physical_room_id WITH =,
   daterange(check_in_date, check_out_date, '[)') WITH &&,
   claim_window WITH &&
 ) WHERE (NOT isempty(claim_window));
COMMIT;
