package io.github.hienpham0344.stayfinder.room.repository;

/** Both searches join these prices to room r before applying price filters or pagination. */
public final class RoomPricingSql {
    private RoomPricingSql() {}

    public static final String DATED = """
             cross join lateral public.stay_total(r.id, :checkIn, :checkOut, r.price) as cost(total)
             cross join lateral (select cost.total as stay_total,
                 round(cost.total / (cast(:checkOut as date) - cast(:checkIn as date))) as price) rate
            """;
    public static final String UNDATED =
            " cross join lateral (select r.price as price, cast(null as numeric) as stay_total) rate ";
}
