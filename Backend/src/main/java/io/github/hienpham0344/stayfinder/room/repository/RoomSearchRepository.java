package io.github.hienpham0344.stayfinder.room.repository;

import io.github.hienpham0344.stayfinder.common.enums.RoomStatus;
import io.github.hienpham0344.stayfinder.room.dto.RoomResponse;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** Room availability search; overlap filtering happens in SQL before LIMIT/OFFSET. */
@Repository
public class RoomSearchRepository {
    private static final Map<String, String> COLUMNS = Map.of("price", "coalesce(rate.stay_total,rate.price)", "capacity", "r.capacity",
            "name", "r.name", "id", "r.id");
    private static final String OVERLAP = " and not exists (select 1 from booking_details d "
            + "join room_snapshot s on s.id=d.room_snapshot_id join bookings b on b.id=d.booking_id "
            + "where s.room_id=r.id and d.stay_status <> 'CANCELLED' and d.check_in_date<:checkOut and d.check_out_date>:checkIn "
            + "and (b.status='confirmed' or (b.status='pending' and b.expires_at>:now)))"
                    + " and not exists (select 1 from room_calendar c where c.room_id=r.id "
                    + "and c.night>=:checkIn and c.night<:checkOut) "
                    + " and not exists (select 1 from booking_change_holds h where h.room_id=r.id "
                    + "and h.status in ('PENDING','REFUND_PENDING') and h.expires_at>:now "
                    + "and h.check_in<:checkOut and h.check_out>:checkIn)";
    private static final String PUBLIC_ACCOMMODATION = " and exists (select 1 from accommodations a "
            + "where a.id=r.accommodation_id and a.status='active' "
            + "and (a.partner_id is null or exists (select 1 from users u where u.id=a.partner_id and u.enabled=true)))";
    private static final String COLS = "r.id,r.accommodation_id,r.room_type_id,r.name,rate.price,rate.stay_total,"
            + "r.description,r.status,r.capacity";

    private final NamedParameterJdbcTemplate jdbc;

    public RoomSearchRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    public Page<RoomResponse> searchAvailable(UUID accommodationId, LocalDate checkIn, LocalDate checkOut,
                                              int guests, Instant now, Pageable page) {
        MapSqlParameterSource params = new MapSqlParameterSource("acc", accommodationId).addValue("guests", guests)
                .addValue("checkIn", checkIn).addValue("checkOut", checkOut).addValue("now", Timestamp.from(now));
        String where = " where r.accommodation_id=:acc and r.status='available' and r.price>0 and r.capacity>=:guests"
                + PUBLIC_ACCOMMODATION + OVERLAP;
        Long total = jdbc.queryForObject("select count(*) from room r" + where, params, Long.class);
        params.addValue("limit", page.getPageSize()).addValue("offset", page.getOffset());
        List<RoomResponse> rows = jdbc.query("select " + COLS + " from room r" + RoomPricingSql.DATED + where + orderBy(page.getSort())
                + " limit :limit offset :offset", params, ROW);
        return new PageImpl<>(rows, page, total == null ? 0 : total);
    }

    public Optional<RoomResponse> findInAccommodation(UUID accommodationId, UUID roomId) {
        return findInAccommodation(accommodationId, roomId, null, null);
    }

    public Optional<RoomResponse> findInAccommodation(UUID accommodationId, UUID roomId,
                                                      LocalDate checkIn, LocalDate checkOut) {
        String pricing = checkIn == null ? RoomPricingSql.UNDATED : RoomPricingSql.DATED;
        return jdbc.query("select " + COLS + " from room r" + pricing
                        + " where r.id=:id and r.accommodation_id=:acc" + PUBLIC_ACCOMMODATION,
                new MapSqlParameterSource("id", roomId).addValue("acc", accommodationId)
                        .addValue("checkIn", checkIn).addValue("checkOut", checkOut), ROW).stream().findFirst();
    }

    public boolean isFreeOfActiveBookings(UUID roomId, LocalDate checkIn, LocalDate checkOut, Instant now) {
        MapSqlParameterSource params = new MapSqlParameterSource("id", roomId)
                .addValue("checkIn", checkIn).addValue("checkOut", checkOut).addValue("now", Timestamp.from(now));
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists (select 1 from room r where r.id=:id" + OVERLAP + ")", params, Boolean.class));
    }

    static String orderBy(Sort sort) {
        StringBuilder sql = new StringBuilder(" order by ");
        boolean idSeen = false;
        for (Sort.Order o : sort) {
            String col = COLUMNS.get(o.getProperty());
            if (col == null) throw new IllegalArgumentException("Unsupported sort " + o.getProperty());
            idSeen |= o.getProperty().equals("id");
            sql.append(col).append(o.isAscending() ? " asc, " : " desc, ");
        }
        return idSeen ? sql.substring(0, sql.length() - 2) : sql.append("r.id desc").toString();
    }

    private static final RowMapper<RoomResponse> ROW = (rs, i) -> new RoomResponse(rs.getObject("id", UUID.class),
            rs.getObject("accommodation_id", UUID.class), rs.getObject("room_type_id", UUID.class),
            rs.getString("name"), rs.getBigDecimal("price"), rs.getString("description"),
            RoomStatus.valueOf(rs.getString("status").toUpperCase()),
            rs.getObject("capacity") == null ? 1 : rs.getInt("capacity"), rs.getBigDecimal("stay_total"));
}
