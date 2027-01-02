package io.github.hienpham0344.stayfinder.accommodation.repository;

import io.github.hienpham0344.stayfinder.accommodation.dto.AccommodationResponse;
import io.github.hienpham0344.stayfinder.accommodation.dto.AccommodationSearch;
import io.github.hienpham0344.stayfinder.common.enums.AccommodationStatus;
import io.github.hienpham0344.stayfinder.room.repository.RoomPricingSql;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
public class AccommodationSearchRepository {
    private final NamedParameterJdbcTemplate jdbc;
    public AccommodationSearchRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    public Page<AccommodationResponse> search(AccommodationSearch request, Pageable page, Instant now) {
        MapSqlParameterSource params = new MapSqlParameterSource("guests", request.guests())
                .addValue("now", Timestamp.from(now));
        StringBuilder room = new StringBuilder("r.accommodation_id=a.id and r.status='available' and r.capacity>0 and r.price>0");
        if (request.checkIn() == null) room.append(" and r.capacity>=:guests");
        if (request.minPrice() != null) { room.append(" and rate.price>=:minPrice"); params.addValue("minPrice", request.minPrice()); }
        if (request.maxPrice() != null) { room.append(" and rate.price<=:maxPrice"); params.addValue("maxPrice", request.maxPrice()); }
        if (request.checkIn() != null) {
            room.append(" and not exists (select 1 from booking_details d join room_snapshot s on s.id=d.room_snapshot_id "
                    + "join bookings b on b.id=d.booking_id where s.room_id=r.id and d.stay_status <> 'CANCELLED' and d.check_in_date<:checkOut "
                    + "and d.check_out_date>:checkIn and (b.status='confirmed' or (b.status='pending' and b.expires_at>:now)))"
                    + " and not exists (select 1 from room_calendar c where c.room_id=r.id "
                    + "and c.night>=:checkIn and c.night<:checkOut) "
                    + " and not exists (select 1 from booking_change_holds h where h.room_id=r.id "
                    + "and h.status in ('PENDING','REFUND_PENDING') and h.expires_at>:now "
                    + "and h.check_in<:checkOut and h.check_out>:checkIn)");
            params.addValue("checkIn", request.checkIn()).addValue("checkOut", request.checkOut());
        }
        // Prefer a single suitable room. With dates, allow the party to split across free rooms.
        StringBuilder from = new StringBuilder(" from accommodations a join lateral (select candidates.id,candidates.price,candidates.stay_total "
                + "from (select r.id,rate.price,rate.stay_total,r.capacity,sum(r.capacity) over () as available_capacity from room r")
                .append(request.checkIn() == null ? RoomPricingSql.UNDATED : RoomPricingSql.DATED).append(" where ")
                .append(room).append(") candidates where available_capacity>=:guests "
                        + "order by (capacity>=:guests) desc,coalesce(stay_total,price),id limit 1) matched on true where a.status='active' "
                        + "and (a.partner_id is null or exists (select 1 from users u where u.id=a.partner_id and u.enabled=true))");
        if (request.q() != null && !request.q().isBlank()) {
            from.append(" and (a.name ilike :q escape '!' or a.address ilike :q escape '!')");
            params.addValue("q", "%" + request.q().trim().replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%");
        }
        if (request.typeId() != null) { from.append(" and a.type_id=:typeId"); params.addValue("typeId", request.typeId()); }
        if (request.featureIds() != null && !request.featureIds().isEmpty()) {
            List<UUID> features = request.featureIds().stream().distinct().toList();
            from.append(" and (select count(distinct f.features_id) from accommodation_features f where f.accommodation_id=a.id and f.features_id in (:features))=:featureCount");
            params.addValue("features", features).addValue("featureCount", features.size());
        }
        String sort = page.getSort().stream().findFirst().map(order -> {
            String column = switch (order.getProperty()) {
                case "name" -> "a.name";
                case "basePrice" -> "coalesce(matched.stay_total,matched.price)";
                default -> "a.created_at";
            };
            return column + (order.isAscending() ? " asc" : " desc");
        }).orElse("a.created_at desc");
        Long total = jdbc.queryForObject("select count(*)" + from, params, Long.class);
        params.addValue("limit", page.getPageSize()).addValue("offset", page.getOffset());
        List<AccommodationResponse> rows = jdbc.query("select a.*,matched.id as matched_room_id,matched.price as matched_price,matched.stay_total"
                + ",(select i.url from images i where i.accommodation_id=a.id and trim(i.url)<>'' order by i.id limit 1) as thumbnail_url"
                + from + " order by " + sort + ",a.id desc limit :limit offset :offset", params, ROW_MAPPER);
        return new PageImpl<>(rows, page, total == null ? 0 : total);
    }

    public static final RowMapper<AccommodationResponse> ROW_MAPPER = (rs, index) -> new AccommodationResponse(
            rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("address"),
            rs.getBigDecimal("latitude"), rs.getBigDecimal("longitude"), rs.getString("description"),
            rs.getBigDecimal("matched_price"), AccommodationStatus.ACTIVE, rs.getObject("type_id", UUID.class),
            rs.getObject("matched_room_id", UUID.class), rs.getBigDecimal("matched_price"), rs.getString("thumbnail_url"),
            rs.getBigDecimal("stay_total"));
}
