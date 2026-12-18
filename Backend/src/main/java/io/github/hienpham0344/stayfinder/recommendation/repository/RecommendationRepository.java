package io.github.hienpham0344.stayfinder.recommendation.repository;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import java.math.BigDecimal;
import java.util.*;

@Repository
public class RecommendationRepository {
    private final NamedParameterJdbcTemplate jdbc;
    public RecommendationRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }
    public List<Preference> preferences(UUID userId) {
        if (userId == null) return List.of();
        return jdbc.query("select pref.id, pref.type_id, pref.price from ("
                + "select a.id as id, a.type_id as type_id, coalesce(max(rs.price), a.base_price) as price, "
                + "max(src.interacted_at) as latest_at from ("
                + "  select f.accommodation_id as acc_id, null::uuid as room_snapshot_id, coalesce(a2.created_at, timestamptz 'epoch') as interacted_at "
                + "    from favorites f join accommodations a2 on a2.id = f.accommodation_id where f.user_id = :userId "
                + "  union all "
                + "  select s.accommodation_id as acc_id, d.room_snapshot_id as room_snapshot_id, b.created_at as interacted_at "
                + "    from bookings b join booking_details d on d.booking_id = b.id "
                + "    join accommodation_snapshot s on s.id = d.accommodation_snapshot_id "
                + "    where b.user_id = :userId and b.status <> 'cancelled'"
                + ") src "
                + "join accommodations a on a.id = src.acc_id "
                + "left join room_snapshot rs on rs.id = src.room_snapshot_id "
                + "group by a.id, a.type_id, a.base_price"
                + ") pref order by pref.latest_at desc nulls last, pref.id desc limit 50",
                Map.of("userId", userId), (rs, i) -> new Preference(
                        rs.getObject("id", UUID.class), rs.getObject("type_id", UUID.class), rs.getBigDecimal("price")));
    }

    public Set<UUID> excludedAccommodationIds(UUID userId) {
        if (userId == null) return Set.of();
        List<UUID> rows = jdbc.query("select f.accommodation_id from favorites f where f.user_id = :userId "
                + "union select s.accommodation_id from bookings b join booking_details d on d.booking_id = b.id "
                + "join accommodation_snapshot s on s.id = d.accommodation_snapshot_id "
                + "where b.user_id = :userId and b.status <> 'cancelled'",
                Map.of("userId", userId), (rs, i) -> rs.getObject(1, UUID.class));
        Set<UUID> excluded = new HashSet<>();
        for (UUID id : rows) {
            if (id != null) excluded.add(id);
        }
        return excluded;
    }
    public Map<UUID, Set<UUID>> features(Collection<UUID> ids) {
        Map<UUID, Set<UUID>> result = new HashMap<>();
        if (ids.isEmpty()) return result;
        jdbc.query("select accommodation_id,features_id from accommodation_features where accommodation_id in (:ids)",
                new MapSqlParameterSource("ids", ids), rs -> {
                    result.computeIfAbsent(rs.getObject("accommodation_id", UUID.class), key -> new HashSet<>())
                            .add(rs.getObject("features_id", UUID.class));
                });
        return result;
    }
    public Map<UUID, Rating> ratings(Collection<UUID> ids) {
        Map<UUID, Rating> result = new HashMap<>();
        if (ids.isEmpty()) return result;
        jdbc.query("select accommodation_id,avg(rating) as average,count(*) as total from reviews "
                + "where hidden=false and accommodation_id in (:ids) group by accommodation_id",
                new MapSqlParameterSource("ids", ids), rs -> {
                    result.put(rs.getObject("accommodation_id", UUID.class), new Rating(rs.getDouble("average"), rs.getLong("total")));
                });
        return result;
    }
    public record Preference(UUID id, UUID typeId, BigDecimal price) { }
    public record Rating(double average, long count) { }
}
