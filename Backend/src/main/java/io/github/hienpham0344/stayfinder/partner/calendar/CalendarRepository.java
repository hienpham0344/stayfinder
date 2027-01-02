package io.github.hienpham0344.stayfinder.partner.calendar;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import java.time.Instant;
import java.time.LocalDate;
import java.sql.Timestamp;
import java.util.List;
import java.util.UUID;
import static io.github.hienpham0344.stayfinder.partner.calendar.CalendarController.*;

@Repository
@RequiredArgsConstructor
class CalendarRepository {
    private final JdbcTemplate db;

    boolean owned(UUID room, UUID partner, boolean lock) {
        return !db.queryForList("""
            select r.id from room r join accommodations a on a.id=r.accommodation_id
            where r.id=? and a.partner_id=?
            """+(lock?" for update of r":""),UUID.class,room,partner).isEmpty();
    }

    List<Day> days(UUID room, LocalDate from, LocalDate until, Instant now) {
        return db.query("""
            with nights as (
              select cast(? as date)+i as night from generate_series(0,cast(? as date)-cast(? as date)-1) i
            )
            select n.night, case when exists (
              select 1 from booking_details d join bookings b on b.id=d.booking_id
              where d.physical_room_id=? and d.stay_status<>'CANCELLED'
              and d.check_in_date<=n.night and d.check_out_date>n.night
              and (b.status='confirmed' or (b.status='pending' and b.expires_at>?))
            ) or exists (
              select 1 from booking_change_holds h where h.room_id=?
              and h.status in ('PENDING','REFUND_PENDING') and h.expires_at>?
              and h.check_in<=n.night and h.check_out>n.night
            ) then 'RESERVED' else coalesce(c.state,'OPEN') end,
            r.price, coalesce(p.price,r.price), p.price
            from nights n join room r on r.id=?
            left join room_calendar c on c.room_id=r.id and c.night=n.night
            left join room_nightly_rates p on p.room_id=r.id and p.night=n.night
            order by n.night
            """,(rs,i)->new Day(rs.getObject(1,LocalDate.class),State.valueOf(rs.getString(2)),
                    rs.getBigDecimal(3),rs.getBigDecimal(4),rs.getBigDecimal(5)),
            from,until,from,room,Timestamp.from(now),room,Timestamp.from(now),room);
    }

    void updatePrices(UUID room, UUID partner, PriceUpdate change) {
        if (change.price() == null) {
            db.update("""
                delete from room_nightly_rates where room_id=? and night>=? and night<?
                and (not ? or extract(isodow from night) in (6,7))
                """,room,change.from(),change.until(),change.weekendsOnly());
            return;
        }
        db.update("""
            with nights as (
              select cast(? as date)+i as night from generate_series(0,cast(? as date)-cast(? as date)-1) i
            )
            insert into room_nightly_rates(room_id,night,price,changed_by)
            select ?,night,?,? from nights where not ? or extract(isodow from night) in (6,7)
            on conflict (room_id,night) do update
            set price=excluded.price, changed_by=excluded.changed_by, changed_at=now()
            """,change.from(),change.until(),change.from(),room,change.price(),partner,change.weekendsOnly());
    }

    void replace(UUID room, UUID partner, Update change) {
        db.update("delete from room_calendar where room_id=? and night>=? and night<?",
                room,change.from(),change.until());
        if (change.state()!=State.OPEN) {
            db.update("""
                insert into room_calendar(room_id,night,state,changed_by)
                select ?,cast(? as date)+i,?,? from generate_series(0,cast(? as date)-cast(? as date)-1) i
                """,room,change.from(),change.state().name(),partner,change.until(),change.from());
        }
    }
}
