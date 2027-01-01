package io.github.hienpham0344.stayfinder.notification.reminder;

import io.github.hienpham0344.stayfinder.booking.service.BookingPolicy;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.sql.DriverManager;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;

@org.junit.jupiter.api.condition.EnabledIfSystemProperty(named = "stayfinder.integration", matches = "true")
class BookingReminderTest {
    @Test
    void sendsOnlyDueRemindersOncePerBookingAndLocalDate() throws Exception {
        var env = System.getenv();
        try (var connection = DriverManager.getConnection(
                env.getOrDefault("STAYFINDER_TEST_DATABASE_URL", "jdbc:postgresql://127.0.0.1:55439/stayfinder_test"),
                env.getOrDefault("STAYFINDER_TEST_DATABASE_USER", "stayfinder_test"),
                env.getOrDefault("STAYFINDER_TEST_DATABASE_PASSWORD", ""))) {
            var jdbc = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
            jdbc.execute("SET search_path TO pg_temp");
            jdbc.execute("""
                CREATE TEMP TABLE bookings(id uuid, user_id uuid, status text, expires_at timestamptz);
                CREATE TEMP TABLE booking_details(booking_id uuid, stay_status text, check_in_date date, check_out_date date);
                CREATE TEMP TABLE inbox(recipient uuid, event_key text, title text, body text, booking_id uuid,
                                        UNIQUE(recipient, event_key));
                INSERT INTO bookings
                SELECT gen_random_uuid(), gen_random_uuid(), 'pending', timestamptz '2026-01-01 18:00+00' + delta
                FROM (VALUES (interval '0 seconds'), (interval '5 minutes'), (interval '301 seconds')) t(delta);
                INSERT INTO bookings VALUES
                    ('00000000-0000-0000-0000-000000000001', gen_random_uuid(), 'confirmed', null),
                    ('00000000-0000-0000-0000-000000000002', gen_random_uuid(), 'cancelled', null);
                INSERT INTO booking_details
                SELECT id, 'EXPECTED', date '2026-01-03', date '2026-01-04'
                FROM bookings CROSS JOIN generate_series(1,2);
                INSERT INTO booking_details
                SELECT id, 'IN', date '2026-01-01', date '2026-01-03' FROM bookings;
                INSERT INTO booking_details
                VALUES ('00000000-0000-0000-0000-000000000003', 'CANCELLED', date '2026-01-03', date '2026-01-04');
                INSERT INTO bookings VALUES
                    ('00000000-0000-0000-0000-000000000003', gen_random_uuid(), 'confirmed', null);
                """);
            var clock = Clock.fixed(Instant.parse("2026-01-01T18:00:00Z"), ZoneOffset.UTC);
            var reminder = new BookingReminder(jdbc, new BookingPolicy(clock, 15, "Asia/Ho_Chi_Minh", "12:00"));
            reminder.sendDue();
            reminder.sendDue();

            assertThat(jdbc.queryForList("""
                SELECT split_part(event_key, ':', 2) FROM inbox
                """, String.class)).containsExactlyInAnyOrder("payment", "arrival", "departure");
            assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM inbox i JOIN bookings b ON b.id = i.booking_id AND b.user_id = i.recipient
                WHERE (event_key LIKE 'reminder:payment:%' AND expires_at = timestamptz '2026-01-01 18:05+00')
                   OR (b.status = 'confirmed' AND event_key LIKE '%:2026-01-03')
                """, Integer.class)).isEqualTo(3);
        }
    }
}
