package io.github.hienpham0344.stayfinder.payment.settlement;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;

@Repository
class SettlementRepository {
    private final NamedParameterJdbcTemplate jdbc;

    SettlementRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    record Revenue(UUID partnerId, String name, int count, BigDecimal gross, BigDecimal refunds, boolean pending) {}

    private MapSqlParameterSource scope(YearMonth month, UUID partner) {
        return new MapSqlParameterSource("start", month.atDay(1)).addValue("end", month.plusMonths(1).atDay(1))
                .addValue("partner", partner);
    }

    // Compute running totals before filtering by owner/month. Differences of rounded running
    // totals allocate every VND exactly once, even for stays split across multiple owners.
    List<Revenue> revenue(YearMonth month, UUID partner) {
        return jdbc.query("""
            with eligible as (
                select d.id, d.booking_id, a.partner_id
                from booking_details d
                join bookings b on b.id = d.booking_id
                join accommodation_snapshot s on s.id = d.accommodation_snapshot_id
                join accommodations a on a.id = s.accommodation_id
                where d.check_out_date >= :start and d.check_out_date < :end
                  and (cast(:partner as uuid) is null or a.partner_id = :partner)
                  and b.status in ('confirmed','completed')
                  and (d.stay_status = 'OUT' or (b.status = 'completed' and d.stay_status = 'EXPECTED'))
            ), paid as (
                select p.booking_id, bool_or(p.status = 'success') as successful,
                    coalesce(sum(r.amount) filter (where r.status = 'SUCCEEDED' and f.detail_id is null), 0) as refunded,
                    bool_or(f.detail_id is null and x.case_status in ('OPEN','REFUND_PENDING')) as pending
                from payments p
                left join payment_anomalies x on x.payment_id = p.id
                    and x.case_reason in ('BOOKING_STAY_REFUND','BOOKING_CANCELLED_REFUND')
                left join stay_refund_allocations f on f.anomaly_id = x.id
                left join payment_refunds r on r.anomaly_id = x.id
                where p.status in ('success','refunded') and p.booking_id in (select booking_id from eligible)
                group by p.booking_id
            ), allocated as (
                -- Room changes already update net_amount when applied.
                select f.detail_id, sum(f.amount) filter (where r.status = 'SUCCEEDED'
                    and split_part(f.reason, ':', 1) <> 'ROOM_CHANGE') as refunded,
                    bool_or(x.case_status in ('OPEN','REFUND_PENDING')) as pending
                from stay_refund_allocations f join payment_anomalies x on x.id = f.anomaly_id
                left join payment_refunds r on r.anomaly_id = x.id
                where f.detail_id in (select id from eligible)
                group by f.detail_id
            ), weights as (
                select d.*, b.total_price,
                    sum(d.subtotal) over (partition by d.booking_id) as basis,
                    -- UUID.compareTo in StayAmounts compares the two signed 64-bit halves.
                    sum(d.subtotal) over (partition by d.booking_id order by
                        (get_byte(uuid_send(d.id), 0) >= 128) desc, substring(uuid_send(d.id) from 1 for 8),
                        (get_byte(uuid_send(d.id), 8) >= 128) desc, d.id) as running
                from booking_details d join bookings b on b.id = d.booking_id
                where d.booking_id in (select booking_id from paid)
            ), amounts as (
                select id, booking_id, coalesce(net_amount,
                    round(total_price * running / nullif(basis,0)) -
                    round(total_price * (running - subtotal) / nullif(basis,0)), 0) as gross
                from weights
            ), lines as (
                select m.*, sum(gross) over (partition by booking_id) as total,
                    sum(gross) over (partition by booking_id order by id) as cumulative
                from amounts m
            )
            select u.id, u.full_name, count(*) as details, sum(l.gross) as gross,
                sum(case when not p.successful or p.refunded >= l.total then l.gross else least(l.gross,
                    coalesce(a.refunded, 0) +
                    round(p.refunded * l.cumulative / l.total) -
                    round(p.refunded * (l.cumulative - l.gross) / l.total)) end) as refunds,
                bool_or(p.pending or a.pending) as pending
            from eligible e join users u on u.id = e.partner_id
            join lines l on l.id = e.id join paid p on p.booking_id = e.booking_id
            left join allocated a on a.detail_id = e.id
            group by u.id, u.full_name order by u.full_name, u.id
            """, scope(month, partner), (rs, i) -> new Revenue(rs.getObject("id", UUID.class),
                rs.getString("full_name"), rs.getInt("details"), rs.getBigDecimal("gross"),
                rs.getBigDecimal("refunds"), rs.getBoolean("pending")));
    }

    // StayRefundService locks the booking before allocating a new obligation.
    void lockBookings(YearMonth month, UUID partner) {
        jdbc.queryForList("""
            select b.id from bookings b where b.id in (
                select d.booking_id from booking_details d
                join accommodation_snapshot s on s.id = d.accommodation_snapshot_id
                join accommodations a on a.id = s.accommodation_id
                where a.partner_id = :partner and d.check_out_date >= :start and d.check_out_date < :end
            ) and b.status in ('confirmed','completed') order by b.id for update
            """, scope(month, partner), UUID.class);
    }

    List<SettlementView> recorded(YearMonth month, UUID partner) {
        return jdbc.query("""
            select s.*, u.full_name from partner_settlements s join users u on u.id = s.partner_id
            where month_start = :start and (cast(:partner as uuid) is null or partner_id = :partner)
            order by u.full_name, partner_id
            """, scope(month, partner), (rs, i) -> new SettlementView(rs.getObject("partner_id", UUID.class),
                rs.getString("full_name"), month.toString(), rs.getInt("detail_count"),
                rs.getBigDecimal("gross"), rs.getBigDecimal("refunds"), rs.getBigDecimal("commission_percent"),
                rs.getBigDecimal("commission"), rs.getBigDecimal("payout"), "PAID",
                rs.getString("transfer_reference"), rs.getString("proof_url"), rs.getTimestamp("recorded_at").toInstant()));
    }

    boolean insert(UUID id, UUID actor, SettlementView row) {
        return jdbc.getJdbcTemplate().update("""
            insert into partner_settlements (id, partner_id, month_start, detail_count, gross, refunds,
                commission_percent, commission, payout, transfer_reference, proof_url, recorded_by, recorded_at)
            values (?,?,?,?,?,?,?,?,?,?,?,?,?) on conflict do nothing
            """, id, row.partnerId(), YearMonth.parse(row.month()).atDay(1), row.detailCount(), row.gross(),
                row.refunds(), row.commissionPercent(), row.commission(), row.payout(), row.transferReference(),
                row.proofUrl(), actor, java.sql.Timestamp.from(row.recordedAt())) == 1;
    }
}
