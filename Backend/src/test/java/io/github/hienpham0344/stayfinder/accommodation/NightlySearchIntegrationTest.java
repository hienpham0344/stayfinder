package io.github.hienpham0344.stayfinder.accommodation;

import io.github.hienpham0344.stayfinder.accommodation.dto.AccommodationSearch;
import io.github.hienpham0344.stayfinder.accommodation.repository.AccommodationSearchRepository;
import io.github.hienpham0344.stayfinder.room.repository.RoomSearchRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
@EnabledIfSystemProperty(named = "stayfinder.integration", matches = "true")
class NightlySearchIntegrationTest {
    @Autowired JdbcTemplate jdbc;
    @Autowired RoomSearchRepository rooms;
    @Autowired AccommodationSearchRepository catalog;

    @Test
    void datedPricesDriveSortingAndMatchingWithoutRoundingTheStayTotal() {
        assertEquals("stayfinder_test", jdbc.queryForObject("select current_database()", String.class));
        UUID owner = UUID.randomUUID(), stay = UUID.randomUUID();
        UUID regular = UUID.randomUUID(), discounted = UUID.randomUUID();
        Instant now = Instant.parse("2027-01-01T00:00:00Z");
        LocalDate in = LocalDate.of(2027, 1, 8), out = in.plusDays(2);
        jdbc.update("insert into users(id,full_name,email,role,created_at) values(?,'Owner',?,'partner',now())",
                owner, owner + "@example.test");
        jdbc.update("insert into accommodations(id,partner_id,name,address,base_price,status,created_at) "
                + "values(?,?,?,'Hanoi',100000,'active',now())", stay, owner, stay.toString());
        jdbc.update("insert into room(id,accommodation_id,name,price,status,capacity,created_at) values "
                + "(?,?,'Regular',100000,'available',2,now()),(?,?,'Discounted',120000,'available',2,now())",
                regular, stay, discounted, stay);
        jdbc.update("insert into room_nightly_rates(room_id,night,price,changed_by) values "
                + "(?,?,60001,?),(?,?,500000,?)", discounted, in.plusDays(1), owner, discounted, out, owner);

        var page = PageRequest.of(0, 1, Sort.by("price"));
        var available = rooms.searchAvailable(stay, in, out, 2, now, page);
        assertEquals(2, available.getTotalElements());
        var first = available.getContent().getFirst();
        assertEquals(discounted, first.id());
        assertEquals(90001, first.price().intValueExact());
        assertEquals(180001, first.stayTotal().intValueExact());
        assertEquals(first, rooms.findInAccommodation(stay, discounted, in, out).orElseThrow());
        var detail = rooms.findInAccommodation(stay, discounted).orElseThrow();
        assertEquals(120000, detail.price().intValueExact());
        assertNull(detail.stayTotal());

        var byPrice = PageRequest.of(0, 1, Sort.by("basePrice"));
        var price = BigDecimal.valueOf(90001);
        var dated = new AccommodationSearch(stay.toString(), null, null, price, price, in, out, 2);
        var match = catalog.search(dated, byPrice, now).getContent().getFirst();
        assertEquals(discounted, match.matchedRoomId());
        assertEquals(90001, match.matchedPrice().intValueExact());
        assertEquals(180001, match.stayTotal().intValueExact());
        var split = new AccommodationSearch(stay.toString(), null, null, null, price, in, out, 3);
        assertTrue(catalog.search(split, byPrice, now).isEmpty());

        var undated = new AccommodationSearch(stay.toString(), null, null, null, null, null, null, 2);
        var base = catalog.search(undated, byPrice, now).getContent().getFirst();
        assertEquals(regular, base.matchedRoomId());
        assertEquals(100000, base.matchedPrice().intValueExact());
        assertNull(base.stayTotal());

        // Both cards round to 100000/night. The room costing 199999 must still win.
        jdbc.update("update room_nightly_rates set price=79999 where room_id=? and night=?", discounted, in.plusDays(1));
        var tied = new AccommodationSearch(stay.toString(), null, null, null, null, in, out, 2);
        assertEquals(199999,catalog.search(tied,byPrice,now).getContent().getFirst().stayTotal().intValueExact());
        assertEquals(199999,rooms.searchAvailable(stay,in,out,2,now,page).getContent().getFirst().stayTotal().intValueExact());
        assertEquals(200000,rooms.searchAvailable(stay,in,out,2,now,PageRequest.of(0,1,Sort.by("price").descending()))
                .getContent().getFirst().stayTotal().intValueExact());
    }
}
