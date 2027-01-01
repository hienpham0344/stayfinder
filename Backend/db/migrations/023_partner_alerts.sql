BEGIN;
CREATE FUNCTION public.notify_host() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    reservation uuid;
    event_name text;
    message text;
BEGIN
    IF TG_TABLE_NAME='bookings' THEN
        IF OLD.status IS NOT DISTINCT FROM NEW.status OR NEW.status NOT IN ('confirmed','cancelled') THEN
            RETURN NEW;
        END IF;
        reservation := NEW.id;
        event_name := 'host:' || NEW.id || ':' || NEW.status;
        message := CASE WHEN NEW.status='confirmed' THEN 'Có đơn đặt phòng mới được xác nhận.'
                        ELSE 'Đơn đặt phòng đã hủy.' END;
    ELSE
        IF NEW.action <> 'CANCEL' THEN RETURN NEW; END IF;
        reservation := NEW.booking_id;
        event_name := 'host:cancel:' || NEW.id;
        message := 'Khách đã hủy một phòng trong đơn.';
    END IF;
    INSERT INTO public.inbox(recipient,event_key,title,body,booking_id)
    SELECT DISTINCT a.partner_id,event_name,'Lịch đặt phòng',message,reservation
    FROM public.booking_details d
    JOIN public.accommodation_snapshot s ON s.id=d.accommodation_snapshot_id
    JOIN public.accommodations a ON a.id=s.accommodation_id
    WHERE d.booking_id=reservation AND a.partner_id IS NOT NULL
      AND (TG_TABLE_NAME='bookings' OR d.id=(to_jsonb(NEW)->>'detail_id')::uuid)
    ON CONFLICT DO NOTHING;
    RETURN NEW;
END;
$$;
CREATE TRIGGER notify_host_booking AFTER UPDATE OF status ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.notify_host();
CREATE TRIGGER notify_host_cancellation AFTER INSERT ON public.stay_events
FOR EACH ROW EXECUTE FUNCTION public.notify_host();
COMMIT;
