package io.github.hienpham0344.stayfinder.payment.repository;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
public class PaymentReceiptRepository {
    private final JdbcTemplate jdbc;

    public PaymentReceiptRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record Transfer(UUID paymentId, UUID transferId, Instant received, BigDecimal amount, BigDecimal applied) {}
    public record Refund(UUID paymentId, UUID transferId, String status, BigDecimal amount, Instant settled) {}

    public List<Transfer> transfers(UUID bookingId) {
        return jdbc.query("""
                select p.id, t.id, coalesce(t.occurred_at, t.created_at), t.amount, r.applied_amount
                from payments p
                join payment_transfer_reconciliation r on r.matched_payment_id = p.id
                join payment_incoming_transfers t on t.id = r.transfer_id
                where p.booking_id = ? and not r.identity_conflict
                  and (r.disposition = 'APPLIED' or (r.disposition = 'EXCEPTION' and exists (
                    select 1 from payment_anomalies a where a.transfer_id = t.id
                      and a.payment_id = p.id and a.booking_id = p.booking_id
                      and a.refund_due_amount > 0 and a.case_status <> 'DISMISSED')))
                order by 3, t.id
                """, (rs, row) -> new Transfer(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                rs.getTimestamp(3).toInstant(), rs.getBigDecimal(4), rs.getBigDecimal(5)), bookingId);
    }

    public List<Refund> refunds(UUID bookingId) {
        return jdbc.query("""
                select p.id, a.transfer_id, coalesce(f.status, a.case_status),
                       coalesce(f.amount, a.refund_due_amount), f.settled_at
                from payments p
                join payment_anomalies a on a.payment_id = p.id and a.booking_id = p.booking_id
                left join payment_refunds f on f.anomaly_id = a.id
                where p.booking_id = ? and a.refund_due_amount > 0
                  and (f.id is not null or a.case_status in ('OPEN','REFUND_PENDING'))
                order by a.created_at, a.id, f.created_at, f.id
                """, (rs, row) -> new Refund(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                rs.getString(3), rs.getBigDecimal(4), rs.getTimestamp(5) == null ? null : rs.getTimestamp(5).toInstant()),
                bookingId);
    }
}
