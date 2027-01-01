package io.github.hienpham0344.stayfinder.booking.repository;

import io.github.hienpham0344.stayfinder.booking.dto.StayViews.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
public class StayRepository {
    private final JdbcTemplate jdbc;

    public StayRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public boolean changing(UUID bookingId, Instant now) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists(select 1 from booking_change_holds where booking_id = ?
                    and status in ('PENDING','REFUND_PENDING') and expires_at > ?)
                """, Boolean.class, bookingId, Timestamp.from(now)));
    }

    public List<Room> rooms(UUID bookingId, UUID partnerId) {
        return jdbc.query("""
                select d.id, r.name from booking_details d
                join room_snapshot r on r.id=d.room_snapshot_id
                join accommodation_snapshot s on s.id=d.accommodation_snapshot_id
                join accommodations a on a.id=s.accommodation_id
                where d.booking_id=? and (cast(? as uuid) is null or a.partner_id=?)
                order by d.id
                """, (rs, i) -> new Room(rs.getObject(1, UUID.class), rs.getString(2)), bookingId, partnerId, partnerId);
    }

    public void record(UUID bookingId, UUID detailId, UUID actorId, String action, String note,
                       BigDecimal refund, Instant now) {
        jdbc.update("""
                insert into stay_events(id,booking_id,detail_id,actor_id,action,note,refund_amount,created_at)
                values (?,?,?,?,?,?,?,?)
                """, UUID.randomUUID(), bookingId, detailId, actorId, action, note, refund, Timestamp.from(now));
    }

    public List<Notice> notices(UUID guest, int page) {
        return jdbc.query("""
                select e.booking_id,e.detail_id,r.name,e.action,e.note,e.refund_amount,e.created_at
                from stay_events e join bookings b on b.id=e.booking_id
                join booking_details d on d.id=e.detail_id join room_snapshot r on r.id=d.room_snapshot_id
                where (cast(? as uuid) is null or b.user_id=?)
                order by e.created_at desc,e.id desc limit 20 offset ?
                """, (rs, i) -> new Notice(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                rs.getString(3), rs.getString(4), rs.getString(5), rs.getBigDecimal(6),
                rs.getTimestamp(7).toInstant()), guest, guest, 20L * page);
    }

    public String changeReason(UUID bookingId, UUID detailId) {
        return jdbc.queryForObject("""
                select 'ROOM_CHANGE:' || id::text from booking_change_holds
                where booking_id=? and detail_id=? and status='REFUND_PENDING'
                """, String.class, bookingId, detailId);
    }

    public BigDecimal allocated(UUID bookingId, UUID detailId, String reason) {
        return jdbc.queryForObject("""
                select coalesce(sum(amount),0) from stay_refund_allocations
                where booking_id=? and detail_id=? and reason=?
                """, BigDecimal.class, bookingId, detailId, reason);
    }

    public BigDecimal reserved(UUID paymentId) {
        return jdbc.queryForObject("""
                select coalesce(sum(refund_due_amount),0) from payment_anomalies
                where payment_id=? and case_reason in ('BOOKING_STAY_REFUND','BOOKING_CANCELLED_REFUND')
                """, BigDecimal.class, paymentId);
    }

    public void allocate(UUID bookingId, UUID detailId, String reason, UUID paymentId, UUID anomalyId,
                         BigDecimal amount) {
        jdbc.update("""
                insert into stay_refund_allocations(booking_id,detail_id,reason,payment_id,anomaly_id,amount)
                values (?,?,?,?,?,?)
                """, bookingId, detailId, reason, paymentId, anomalyId, amount);
    }
}
