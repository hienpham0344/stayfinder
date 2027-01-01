BEGIN;

CREATE FUNCTION public.notify_inbox_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    recipient_id uuid;
    booking_ref uuid;
    event_status text;
    heading text;
    message text;
    event_id text := TG_TABLE_NAME || ':' || NEW.id;
BEGIN
    IF TG_TABLE_NAME = 'stay_events' THEN
        booking_ref := NEW.booking_id;
        event_status := NEW.action;
        heading := 'Cập nhật lưu trú';
        message := CASE NEW.action
            WHEN 'IN' THEN 'Đã nhận phòng.'
            WHEN 'OUT' THEN 'Đã trả phòng.'
            WHEN 'ABSENT' THEN 'Đã ghi nhận khách không đến.'
            WHEN 'CANCEL' THEN 'Đã hủy phòng.'
            WHEN 'INCIDENT' THEN 'Đã ghi nhận sự cố trong kỳ lưu trú.'
        END;
    ELSE
        IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
            RETURN NEW;
        END IF;
        event_status := NEW.status;
        CASE TG_TABLE_NAME
            WHEN 'bookings' THEN
                recipient_id := NEW.user_id;
                booking_ref := NEW.id;
                heading := 'Cập nhật đặt phòng';
                message := CASE NEW.status
                    WHEN 'pending' THEN 'Đơn đặt phòng đang chờ thanh toán.'
                    WHEN 'confirmed' THEN 'Đơn đặt phòng đã được xác nhận.'
                    WHEN 'cancelled' THEN 'Đơn đặt phòng đã bị hủy.'
                    WHEN 'completed' THEN 'Kỳ lưu trú đã hoàn tất.'
                END;
            WHEN 'payments' THEN
                booking_ref := NEW.booking_id;
                heading := 'Cập nhật thanh toán';
                message := CASE NEW.status
                    WHEN 'pending' THEN 'Giao dịch đang chờ thanh toán.'
                    WHEN 'success' THEN 'Thanh toán thành công.'
                    WHEN 'failed' THEN 'Thanh toán không thành công.'
                    WHEN 'refunded' THEN 'Khoản thanh toán đã được hoàn lại.'
                END;
            WHEN 'payment_refunds' THEN
                SELECT coalesce(a.booking_id, p.booking_id) INTO booking_ref
                FROM public.payment_anomalies a
                LEFT JOIN public.payments p ON p.id = a.payment_id
                WHERE a.id = NEW.anomaly_id;
                heading := 'Cập nhật hoàn tiền';
                message := CASE NEW.status
                    WHEN 'REQUESTED' THEN 'Đã tiếp nhận yêu cầu hoàn tiền.'
                    WHEN 'APPROVED' THEN 'Yêu cầu hoàn tiền đã được duyệt.'
                    WHEN 'TRANSFER_RECORDED' THEN 'Đã ghi nhận giao dịch chuyển tiền hoàn.'
                    WHEN 'SUCCEEDED' THEN 'Hoàn tiền thành công.'
                    WHEN 'FAILED' THEN 'Hoàn tiền không thành công.'
                END;
            WHEN 'partner_applications' THEN
                recipient_id := NEW.user_id;
                event_id := event_id || ':' || NEW.version;
                heading := 'Hồ sơ đối tác';
                message := CASE NEW.status
                    WHEN 'APPROVED' THEN 'Hồ sơ đối tác đã được duyệt.'
                    WHEN 'REJECTED' THEN 'Hồ sơ đối tác đã bị từ chối.'
                    WHEN 'CHANGES' THEN 'Vui lòng bổ sung hồ sơ đối tác.'
                END;
            WHEN 'accommodations' THEN
                recipient_id := NEW.partner_id;
                event_id := event_id || ':' || NEW.version;
                heading := coalesce(NEW.name, 'Cơ sở lưu trú');
                message := CASE NEW.status
                    WHEN 'active' THEN 'Cơ sở lưu trú đã được duyệt.'
                    WHEN 'inactive' THEN 'Cơ sở lưu trú hiện không hoạt động.'
                END;
        END CASE;
    END IF;

    IF booking_ref IS NOT NULL AND TG_TABLE_NAME <> 'bookings' THEN
        SELECT user_id INTO recipient_id FROM public.bookings WHERE id = booking_ref;
    END IF;
    IF recipient_id IS NOT NULL AND message IS NOT NULL THEN
        INSERT INTO public.inbox(recipient, event_key, title, body, booking_id)
        VALUES (recipient_id, event_id || ':' || event_status, heading, message, booking_ref)
        ON CONFLICT DO NOTHING;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER notify_bookings AFTER INSERT OR UPDATE OF status ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.notify_inbox_event();
CREATE TRIGGER notify_payments AFTER INSERT OR UPDATE OF status ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.notify_inbox_event();
CREATE TRIGGER notify_payment_refunds AFTER INSERT OR UPDATE OF status ON public.payment_refunds
FOR EACH ROW EXECUTE FUNCTION public.notify_inbox_event();
CREATE TRIGGER notify_stay_events AFTER INSERT ON public.stay_events
FOR EACH ROW EXECUTE FUNCTION public.notify_inbox_event();
CREATE TRIGGER notify_partner_applications AFTER INSERT OR UPDATE OF status ON public.partner_applications
FOR EACH ROW EXECUTE FUNCTION public.notify_inbox_event();
CREATE TRIGGER notify_accommodations AFTER INSERT OR UPDATE OF status ON public.accommodations
FOR EACH ROW EXECUTE FUNCTION public.notify_inbox_event();
COMMIT;
