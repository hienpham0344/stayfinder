BEGIN;
ALTER TABLE public.booking_details
 ADD COLUMN stay_status varchar NOT NULL DEFAULT 'EXPECTED'
   CHECK (stay_status IN ('EXPECTED','IN','OUT','ABSENT','CANCELLED')),
 ADD COLUMN net_amount numeric(19,0) CHECK (net_amount >= 0);

CREATE OR REPLACE FUNCTION public.booking_details_before_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id, NEW.booking_id, NEW.accommodation_snapshot_id, NEW.quantity, NEW.guests, NEW.physical_room_id)
    IS DISTINCT FROM
    (OLD.id, OLD.booking_id, OLD.accommodation_snapshot_id, OLD.quantity, OLD.guests, OLD.physical_room_id) THEN
  RAISE EXCEPTION 'booking detail identity is immutable' USING ERRCODE = '23514';
 END IF;

 IF current_setting('stayfinder.change_detail', true) = OLD.id::text
    AND OLD.stay_status = 'EXPECTED' AND NEW.stay_status = 'EXPECTED' THEN
  SELECT room_id INTO NEW.physical_room_id FROM public.room_snapshot WHERE id = NEW.room_snapshot_id;
  NEW.claim_window := OLD.claim_window;
  RETURN NEW;
 END IF;

 IF (NEW.room_snapshot_id, NEW.check_in_date, NEW.check_out_date, NEW.subtotal, NEW.net_amount)
    IS DISTINCT FROM
    (OLD.room_snapshot_id, OLD.check_in_date, OLD.check_out_date, OLD.subtotal, OLD.net_amount) THEN
  RAISE EXCEPTION 'booking_details rows are immutable' USING ERRCODE = '23514';
 END IF;

 IF pg_trigger_depth() >= 2 AND current_setting('stayfinder.booking_sync', true) = 'on'
    AND NEW.stay_status = OLD.stay_status THEN
  -- Parent confirmation must never reclaim a cancelled room.
  IF OLD.stay_status = 'CANCELLED' THEN NEW.claim_window := 'empty'::tstzrange; END IF;
  RETURN NEW;
 END IF;
 IF NEW.stay_status <> OLD.stay_status AND OLD.stay_status <> 'CANCELLED'
    AND NEW.claim_window IS NOT DISTINCT FROM OLD.claim_window THEN
  IF NEW.stay_status = 'CANCELLED' THEN NEW.claim_window := 'empty'::tstzrange; END IF;
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'booking_details rows are immutable' USING ERRCODE = '23514';
END $$;
COMMIT;
