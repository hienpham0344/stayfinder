package io.github.hienpham0344.stayfinder.notification.reminder;

import io.github.hienpham0344.stayfinder.booking.service.BookingPolicy;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;

@Repository
public class BookingReminder {
    private final JdbcTemplate jdbc;
    private final BookingPolicy policy;

    public BookingReminder(JdbcTemplate jdbc, BookingPolicy policy) {
        this.jdbc = jdbc;
        this.policy = policy;
    }

    public void sendDue() {
        var now = OffsetDateTime.ofInstant(policy.now(), ZoneOffset.UTC);
        var tomorrow = now.atZoneSameInstant(policy.zone()).toLocalDate().plusDays(1);
        jdbc.update("""
            INSERT INTO inbox(recipient, event_key, title, body, booking_id)
            SELECT user_id, 'reminder:payment:' || id, 'Sắp hết thời gian giữ phòng',
                   'Vui lòng thanh toán trước khi hết thời gian giữ phòng.', id
            FROM bookings
            WHERE status = 'pending' AND user_id IS NOT NULL AND expires_at > ? AND expires_at <= ?
            UNION ALL
            SELECT DISTINCT b.user_id, 'reminder:' || r.kind || ':' || b.id || ':' || to_char(r.due, 'YYYY-MM-DD'),
                   r.title, r.body, b.id
            FROM bookings b JOIN booking_details d ON d.booking_id = b.id
            CROSS JOIN LATERAL (VALUES
                ('arrival', d.check_in_date, d.stay_status = 'EXPECTED',
                 'Sắp đến ngày nhận phòng', 'Bạn có lịch nhận phòng vào ngày mai.'),
                ('departure', d.check_out_date, d.stay_status IN ('EXPECTED', 'IN'),
                 'Sắp đến ngày trả phòng', 'Bạn có lịch trả phòng vào ngày mai.')
            ) r(kind, due, eligible, title, body)
            WHERE b.status = 'confirmed' AND b.user_id IS NOT NULL AND r.eligible AND r.due = ?
            ON CONFLICT DO NOTHING
            """, now, now.plusMinutes(5), tomorrow);
    }
}
