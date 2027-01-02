BEGIN;

CREATE OR REPLACE FUNCTION public.booking_details_before_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id, NEW.booking_id, NEW.quantity, NEW.guests, NEW.physical_room_id)
    IS DISTINCT FROM
    (OLD.id, OLD.booking_id, OLD.quantity, OLD.guests, OLD.physical_room_id) THEN
  RAISE EXCEPTION 'booking detail identity is immutable' USING ERRCODE = '23514';
 END IF;

 -- A transfer may only replace both snapshots, never change dates, money or claims.
 IF NEW.accommodation_snapshot_id IS DISTINCT FROM OLD.accommodation_snapshot_id THEN
  IF current_setting('stayfinder.transfer_snapshot', true) IS DISTINCT FROM NEW.accommodation_snapshot_id::text
     OR OLD.stay_status <> 'EXPECTED' OR NEW.stay_status <> 'EXPECTED'
     OR NEW.room_snapshot_id IS NOT DISTINCT FROM OLD.room_snapshot_id
     OR (NEW.check_in_date, NEW.check_out_date, NEW.subtotal, NEW.net_amount, NEW.claim_window)
        IS DISTINCT FROM
        (OLD.check_in_date, OLD.check_out_date, OLD.subtotal, OLD.net_amount, OLD.claim_window) THEN
   RAISE EXCEPTION 'invalid suspension transfer' USING ERRCODE = '23514';
  END IF;

  SELECT r.id INTO NEW.physical_room_id
    FROM public.room_snapshot s
    JOIN public.room r ON r.id = s.room_id
    JOIN public.accommodation_snapshot dest ON dest.accommodation_id = r.accommodation_id
    JOIN public.accommodations a ON a.id = dest.accommodation_id
    JOIN public.accommodation_snapshot src ON src.id = OLD.accommodation_snapshot_id
    JOIN public.room_snapshot prior ON prior.id = OLD.room_snapshot_id
   WHERE s.id = NEW.room_snapshot_id AND dest.id = NEW.accommodation_snapshot_id
     AND src.accommodation_id <> dest.accommodation_id
     AND s.price IS NOT DISTINCT FROM prior.price
     AND a.status = 'active' AND r.status = 'available' AND r.capacity >= OLD.guests;
  IF NOT FOUND THEN
   RAISE EXCEPTION 'invalid transfer snapshots' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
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
