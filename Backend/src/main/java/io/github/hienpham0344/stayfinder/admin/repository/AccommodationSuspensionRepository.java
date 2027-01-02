package io.github.hienpham0344.stayfinder.admin.repository;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.time.Instant;
import java.sql.Timestamp;

@Repository
@RequiredArgsConstructor
public class AccommodationSuspensionRepository {
    private final JdbcTemplate db;

    public record AccommodationRow(UUID id, String name, String status, long version) { }
    public record DetailRow(UUID bookingId, UUID userId, String bookingStatus, UUID detailId,
                            LocalDate checkIn, LocalDate checkOut, BigDecimal subtotal,
                            BigDecimal netAmount, int guests) { }

    public AccommodationRow accommodation(UUID id) {
        return db.queryForObject("""
                select id,name,status,version from accommodations where id=?
                """, (rs, i) -> new AccommodationRow(rs.getObject("id", UUID.class), rs.getString("name"),
                rs.getString("status"), rs.getLong("version")), id);
    }

    public List<DetailRow> futureDetails(UUID accommodationId, LocalDate today, Instant now) {
        return db.query("""
                select b.id,b.user_id,b.status,d.id,d.check_in_date,d.check_out_date,d.subtotal,
                       coalesce(d.net_amount,round(d.subtotal*b.total_price/nullif(b.subtotal,0)),d.subtotal),d.guests
                from booking_details d
                join bookings b on b.id=d.booking_id
                join accommodation_snapshot s on s.id=d.accommodation_snapshot_id
                where s.accommodation_id=? and d.stay_status='EXPECTED'
                  and d.check_in_date>=?
                  and b.status in ('pending','confirmed')
                  and (b.status='confirmed' or b.expires_at>?)
                order by b.id,d.check_in_date,d.id
                """, (rs, i) -> new DetailRow(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                rs.getString(3), rs.getObject(4, UUID.class), rs.getObject(5, LocalDate.class),
                rs.getObject(6, LocalDate.class), rs.getBigDecimal(7), rs.getBigDecimal(8), rs.getInt(9)),
                accommodationId,today,Timestamp.from(now));
    }

    public List<UUID> refundAnomalyIds(UUID booking, UUID detail) {
        return db.queryForList("""
                select anomaly_id from stay_refund_allocations
                where booking_id=? and detail_id=? and reason='SUSPENSION' order by anomaly_id
                """,UUID.class,booking,detail);
    }

    public boolean eligibleHost(UUID partner) {
        return Boolean.TRUE.equals(db.queryForObject(
                "select exists(select 1 from users where id=? and enabled and role='partner')",Boolean.class,partner));
    }
}
