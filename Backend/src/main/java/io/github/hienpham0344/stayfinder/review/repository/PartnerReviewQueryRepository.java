package io.github.hienpham0344.stayfinder.review.repository;

import io.github.hienpham0344.stayfinder.review.dto.PartnerReviewDtos;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.util.Optional;
import java.util.UUID;

@Repository
public class PartnerReviewQueryRepository {
    private static final String OWNED = " from reviews r join accommodations a on a.id=r.accommodation_id "
            + "where a.partner_id=:partnerId";
    private static final String COLUMNS = "select r.*,a.name as stay_name,"
            + "coalesce((select nullif(btrim(u.full_name),'') from users u where u.id=r.user_id),'Khách hàng') as guest_name,"
            + "(select string_agg(distinct s.name, ', ' order by s.name) from booking_details d "
            + "join room_snapshot s on s.id=d.room_snapshot_id "
            + "join accommodation_snapshot ac on ac.id=d.accommodation_snapshot_id "
            + "where d.booking_id=r.booking_id and ac.accommodation_id=r.accommodation_id) as room_name";
    private final NamedParameterJdbcTemplate jdbc;

    public PartnerReviewQueryRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    public Page<PartnerReviewDtos.ReviewView> search(UUID partnerId, UUID accommodationId, Integer rating,
                                                    Boolean replied, Pageable page) {
        MapSqlParameterSource params = new MapSqlParameterSource("partnerId", partnerId);
        StringBuilder from = new StringBuilder(OWNED);
        if (accommodationId != null) {
            from.append(" and r.accommodation_id=:accommodationId");
            params.addValue("accommodationId", accommodationId);
        }
        if (rating != null) { from.append(" and r.rating=:rating"); params.addValue("rating", rating); }
        if (replied != null) from.append(replied ? " and r.reply is not null" : " and r.reply is null");
        Long total = jdbc.queryForObject("select count(*)" + from, params, Long.class);
        params.addValue("limit", page.getPageSize()).addValue("offset", page.getOffset());
        var rows = jdbc.query(COLUMNS + from + " order by r.created_at desc,r.id desc limit :limit offset :offset",
                params, ROW_MAPPER);
        return new PageImpl<>(rows, page, total == null ? 0 : total);
    }

    public Optional<PartnerReviewDtos.ReviewView> findOwned(UUID id, UUID partnerId) {
        return jdbc.query(COLUMNS + OWNED + " and r.id=:id",
                new MapSqlParameterSource("partnerId", partnerId).addValue("id", id), ROW_MAPPER).stream().findFirst();
    }

    public PartnerReviewDtos.Statistics statistics(UUID partnerId, UUID accommodationId) {
        MapSqlParameterSource params = new MapSqlParameterSource("partnerId", partnerId);
        String from = OWNED;
        if (accommodationId != null) {
            from += " and r.accommodation_id=:accommodationId";
            params.addValue("accommodationId", accommodationId);
        }
        return jdbc.queryForObject("select count(*) filter (where not r.hidden) as total,"
                + "coalesce(avg(r.rating) filter (where not r.hidden),0) as average,"
                + "count(*) filter (where not r.hidden and r.reply is not null) as replied,"
                + "count(*) filter (where not r.hidden and r.reply is null) as unreplied,"
                + "count(*) filter (where not r.hidden and r.rating>=4) as satisfied,"
                + "count(*) filter (where r.hidden) as hidden" + from, params,
                (rs, index) -> new PartnerReviewDtos.Statistics(rs.getLong("total"), rs.getDouble("average"),
                        rs.getLong("replied"), rs.getLong("unreplied"), rs.getLong("satisfied"), rs.getLong("hidden")));
    }

    private static final RowMapper<PartnerReviewDtos.ReviewView> ROW_MAPPER = (rs, index) -> {
        Timestamp created = rs.getTimestamp("created_at"), replied = rs.getTimestamp("replied_at");
        return new PartnerReviewDtos.ReviewView(rs.getObject("id", UUID.class), rs.getObject("booking_id", UUID.class),
                rs.getObject("accommodation_id", UUID.class), rs.getString("guest_name"), rs.getString("stay_name"),
                rs.getString("room_name"), rs.getObject("rating", Integer.class), created == null ? null : created.toInstant(),
                rs.getString("comment"), rs.getString("reply"), replied == null ? null : replied.toInstant(),
                rs.getBoolean("hidden"), rs.getLong("version"));
    };
}
