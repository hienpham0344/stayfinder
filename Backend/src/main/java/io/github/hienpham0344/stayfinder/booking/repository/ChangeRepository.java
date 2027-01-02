package io.github.hienpham0344.stayfinder.booking.repository;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import java.math.BigDecimal;
import java.time.*;
import java.sql.Timestamp;
import java.util.*;

@Repository @RequiredArgsConstructor
public class ChangeRepository {
    private final JdbcTemplate db;
    public record Hold(UUID id, UUID bookingId, UUID detailId, UUID roomId, UUID snapshotId, LocalDate checkIn,
                       LocalDate checkOut, BigDecimal delta, BigDecimal subtotal, Instant expires, String status, UUID paymentId) {}

    public Optional<Hold> active(UUID bookingId, Instant now) {
        return db.query("""
                select * from booking_change_holds where booking_id=? and status in ('PENDING','REFUND_PENDING')
                and expires_at>?
                """, (rs,i)-> new Hold(rs.getObject("id",UUID.class),bookingId,rs.getObject("detail_id",UUID.class),
                rs.getObject("room_id",UUID.class),rs.getObject("snapshot_id",UUID.class),
                rs.getObject("check_in",LocalDate.class),rs.getObject("check_out",LocalDate.class),
                rs.getBigDecimal("delta"),rs.getBigDecimal("subtotal"),rs.getTimestamp("expires_at").toInstant(),
                rs.getString("status"),rs.getObject("payment_id",UUID.class)),bookingId,Timestamp.from(now)).stream().findFirst();
    }

    public void expire(UUID bookingId, Instant now) {
        db.update("""
            with expired as (update booking_change_holds set status='EXPIRED'
            where booking_id=? and status='PENDING' and expires_at<=? returning payment_id)
            update payments set status='failed' where status='pending' and id in (select payment_id from expired)
            """,bookingId,Timestamp.from(now));
    }

    public boolean occupied(UUID room, UUID detail, LocalDate start, LocalDate end, Instant now) {
        return Boolean.TRUE.equals(db.queryForObject("""
            select exists(select 1 from booking_details d join bookings b on b.id=d.booking_id
            where d.physical_room_id=? and d.id<>? and d.stay_status<>'CANCELLED'
            and d.check_in_date<? and d.check_out_date>? and (b.status='confirmed' or (b.status='pending' and b.expires_at>?)))
            or exists(select 1 from booking_change_holds where room_id=? and detail_id<>?
            and check_in<? and check_out>? and status in ('PENDING','REFUND_PENDING') and expires_at>?)
            or exists(select 1 from room_calendar where room_id=? and night>=? and night<?)
            """,Boolean.class,room,detail,end,start,Timestamp.from(now),room,detail,end,start,Timestamp.from(now),room,start,end));
    }

    public void save(Hold h, UUID oldSnapshot, LocalDate from, LocalDate to, Instant now) {
        db.update("""
            insert into booking_change_holds(id,booking_id,detail_id,room_id,snapshot_id,check_in,check_out,
            delta,subtotal,expires_at,status,original_snapshot_id,original_start,original_end,created_at)
            values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,h.id(),h.bookingId(),h.detailId(),h.roomId(),h.snapshotId(),h.checkIn(),h.checkOut(),
            h.delta(),h.subtotal(),Timestamp.from(h.expires()),h.status(),oldSnapshot,from,to,Timestamp.from(now));
    }
    public void linkPayment(UUID id, UUID payment) {
        db.update("update booking_change_holds set payment_id=? where id=?",payment,id);
    }
    public boolean paid(Hold h) {
        return Boolean.TRUE.equals(db.queryForObject("select exists(select 1 from payments where id=? and booking_id=? and amount=? and status='success')",
                Boolean.class,h.paymentId(),h.bookingId(),h.delta()));
    }
    public List<UUID> refunds(UUID booking) {
        return db.queryForList("select id from payment_anomalies where booking_id=? and refund_due_amount>0",UUID.class,booking);
    }
    public void linkRefund(UUID id, UUID anomaly) {
        db.update("insert into booking_change_refunds values(?,?)",id,anomaly);
    }
    public boolean refunded(UUID id, UUID anomaly) {
        return Boolean.TRUE.equals(db.queryForObject("""
            select exists(select 1 from booking_change_refunds where change_id=? and anomaly_id=?)
            and not exists(select 1 from booking_change_refunds r join payment_anomalies a on a.id=r.anomaly_id
            where r.change_id=? and a.case_status<>'REFUNDED')
            """,Boolean.class,id,anomaly,id));
    }
    public void apply(Hold h, Instant now) {
        db.queryForObject("select set_config('stayfinder.change_detail',?,true)",String.class,h.detailId().toString());
        if (db.update("""
            update booking_details set room_snapshot_id=?,check_in_date=?,check_out_date=?,subtotal=?,
            net_amount=coalesce(net_amount,(select total_price from bookings where id=?))+?
            where id=? and booking_id=? and stay_status='EXPECTED'
            """,h.snapshotId(),h.checkIn(),h.checkOut(),h.subtotal(),h.bookingId(),h.delta(),h.detailId(),h.bookingId())!=1)
            throw new IllegalStateException("Booking detail changed");
        db.queryForObject("select set_config('stayfinder.change_detail','',true)",String.class);
        db.update("update booking_change_holds set status='APPLIED',applied_at=? where id=?",Timestamp.from(now),h.id());
    }
}
