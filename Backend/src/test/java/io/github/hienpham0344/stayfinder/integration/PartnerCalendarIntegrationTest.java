package io.github.hienpham0344.stayfinder.integration;

import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.security.JwtService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@EnabledIfSystemProperty(named = "stayfinder.integration", matches = "true")
class PartnerCalendarIntegrationTest {
    private static final String CALENDAR = "/api/partner/rooms/{roomId}/calendar";
    private static final LocalDate TODAY = LocalDate.of(2027, 1, 2);

    @TestConfiguration
    static class CalendarTime {
        @Bean @Primary
        Clock testClock() {
            // 00:01 in Ho Chi Minh City, still the previous day in UTC.
            return Clock.fixed(Instant.parse("2027-01-01T17:01:00Z"), ZoneOffset.UTC);
        }
    }

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired JsonMapper json;
    @Autowired JwtService jwt;
    @Autowired EntityManager entities;

    private final UUID owner = UUID.randomUUID(), other = UUID.randomUUID(), guest = UUID.randomUUID();
    private final UUID stay = UUID.randomUUID(), room = UUID.randomUUID();

    @BeforeEach
    void fixture() {
        if (!"stayfinder_test".equals(jdbc.queryForObject("select current_database()", String.class)))
            throw new IllegalStateException("Refusing fixture outside stayfinder_test");
        for (UUID id : new UUID[]{owner, other, guest}) {
            jdbc.update("insert into users(id,full_name,email,role,created_at) values(?,'Calendar user',?,?,current_timestamp)",
                    id, id + "@example.test", id.equals(guest) ? "customer" : "partner");
        }
        jdbc.update("insert into accommodations(id,partner_id,name,address,base_price,status,created_at) "
                + "values(?,?,?,'Hanoi',100000,'active',current_timestamp)", stay, owner, "Calendar " + stay);
        jdbc.update("insert into room(id,accommodation_id,name,price,status,capacity,created_at) "
                + "values(?,?,'Only room',100000,'available',2,current_timestamp)", room, stay);
    }

    @ParameterizedTest
    @ValueSource(strings = {"BLOCKED", "EXTERNAL"})
    void closingOneNightPreventsOverlappingSearchAndBookingUntilReopened(String state) throws Exception {
        LocalDate from = TODAY.plusDays(3), until = from.plusDays(1);
        LocalDate arrival = from.minusDays(1);
        assertSearch(arrival, until, true);
        assertDays(result(write(from, until, state), owner, 200), from, state);
        assertDays(result(read(arrival, until.plusDays(1)), owner, 200), arrival, "OPEN", state, "OPEN");
        assertSearch(arrival, from, true);
        assertSearch(until, until.plusDays(1), true);
        assertSearch(arrival, until, false);
        result(book(arrival, until), guest, 409);

        assertDays(result(write(from, until, "OPEN"), owner, 200), from, "OPEN");
        assertSearch(arrival, until, true);
        assertTrue(result(book(arrival, until), guest, 200).hasNonNull("id"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"OPEN", "BLOCKED", "EXTERNAL"})
    void reservedNightRejectsEntireEditButCheckoutIsEditable(String state) throws Exception {
        LocalDate from = TODAY.plusDays(4), until = from.plusDays(2);
        LocalDate before = from.minusDays(1), end = until.plusDays(1);
        result(book(from, until), guest, 200);
        result(write(before, from, "BLOCKED"), owner, 200);
        result(write(until, end, "EXTERNAL"), owner, 200);
        String[] expected = {"BLOCKED", "RESERVED", "RESERVED", "EXTERNAL"};
        assertDays(result(read(before, end), owner, 200), before, expected);
        result(write(before, end, state), owner, 409);
        assertDays(result(read(before, end), owner, 200), before, expected);
    }

    @Test
    void calendarAndPriceEditsRequireTheOwningPartner() throws Exception {
        LocalDate until = TODAY.plusDays(1);
        for (UUID user : new UUID[]{null, guest, other}) {
            int expected = user == null ? 401 : user.equals(guest) ? 403 : 404;
            result(read(TODAY, until), user, expected);
            result(write(TODAY, until, "BLOCKED"), user, expected);
            result(prices(TODAY, until, 150000, false), user, expected);
        }
        JsonNode days = result(read(TODAY, until), owner, 200);
        assertDays(days, TODAY, "OPEN");
        assertPrice(days.get(0), null);
    }

    @Test
    void weekendOverrideAndResetPreserveAdjacentWeekdayRates() throws Exception {
        LocalDate friday = TODAY.plusDays(6), until = friday.plusDays(4);
        result(prices(friday, until, 1, false), owner, 200);
        JsonNode days = result(prices(friday, until, 1_000_000_000, true), owner, 200);
        assertDays(days, friday, "OPEN", "OPEN", "OPEN", "OPEN");
        assertPrice(days.get(0), 1);
        assertPrice(days.get(1), 1_000_000_000);
        assertPrice(days.get(2), 1_000_000_000);
        assertPrice(days.get(3), 1);
        assertEquals(days, result(read(friday, until), owner, 200));

        JsonNode reset = result(prices(friday, until, null, true), owner, 200);
        assertDays(reset, friday, "OPEN", "OPEN", "OPEN", "OPEN");
        assertPrice(reset.get(0), 1);
        assertPrice(reset.get(1), null);
        assertPrice(reset.get(2), null);
        assertPrice(reset.get(3), 1);
        assertEquals(reset, result(read(friday, until), owner, 200));
    }

    @ParameterizedTest
    @ValueSource(strings = {"-1", "0", "100000.5", "1000000001"})
    void rejectsInvalidNightlyPrice(String price) throws Exception {
        LocalDate until = TODAY.plusDays(1);
        result(prices(TODAY, until, new BigDecimal(price), false), owner, 400);
        assertPrice(result(read(TODAY, until), owner, 200).get(0), null);
    }

    @Test
    void accommodationSelectsTheCheapestRoomForTheRequestedDates() throws Exception {
        LocalDate from = TODAY.plusDays(3), until = from.plusDays(2);
        jdbc.update("insert into room(id,accommodation_id,name,price,status,capacity,created_at) "
                + "values(?,?,'Second room',90000,'available',2,current_timestamp)", UUID.randomUUID(), stay);
        JsonNode original = assertSearch(from, until, true).get(0);
        assertMoney(original, "matchedPrice", 90000);
        assertMoney(original, "stayTotal", 180000);

        result(prices(from, from.plusDays(1), 70001, false), owner, 200);
        JsonNode discounted = assertSearch(from, until, true).get(0);
        assertMoney(discounted, "matchedPrice", 85001);
        assertMoney(discounted, "stayTotal", 170001);
    }

    @Test
    void partialOverlapRoundsOnlySearchAverageAndPreservesBookedAmounts() throws Exception {
        LocalDate from = TODAY.plusDays(3), until = from.plusDays(2);
        // The override overlaps just the second night and extends through checkout day.
        result(prices(from.plusDays(1), until.plusDays(1), 150001, false), owner, 200);
        JsonNode rooms = result(get("/api/accommodations/{id}/rooms", stay).param("guests", "2")
                .param("checkIn", from.toString()).param("checkOut", until.toString()), null, 200).path("content");
        assertEquals(1, rooms.size());
        assertEquals(room.toString(), rooms.get(0).path("id").asText());
        assertMoney(rooms.get(0), "price", 125001);
        assertMoney(rooms.get(0), "stayTotal", 250001);
        JsonNode match = assertSearch(from, until, true).get(0);
        assertMoney(match, "matchedPrice", 125001);
        assertMoney(match, "stayTotal", 250001);

        JsonNode quote = result(bookingRequest("/api/bookings/quote", from, until, null), guest, 200);
        assertMoney(quote, "subtotal", 250001);
        assertMoney(quote, "totalPrice", 250001);
        JsonNode booked = result(bookingRequest("/api/bookings", from, until, 250001), guest, 200);
        assertMoney(booked, "totalPrice", 250001);
        JsonNode detail = booked.path("details").get(0);
        assertMoney(detail, "subtotal", 250001);
        assertMoney(detail, "netAmount", 250001);
        UUID snapshot = UUID.fromString(detail.path("roomSnapshotId").asText());
        String snapshotSql = "select price from room_snapshot where id=?";
        BigDecimal bookedRate = jdbc.queryForObject(snapshotSql, BigDecimal.class, snapshot);

        JsonNode changed = result(prices(from, until, 170000, false), owner, 200);
        assertDays(changed, from, "RESERVED", "RESERVED");
        assertPrice(changed.get(0), 170000);
        assertPrice(changed.get(1), 170000);
        entities.clear();
        JsonNode saved = result(get("/api/bookings/{id}", booked.path("id").asText()), guest, 200);
        assertMoney(saved, "totalPrice", 250001);
        assertEquals(detail, saved.path("details").get(0));
        assertEquals(bookedRate, jdbc.queryForObject(snapshotSql, BigDecimal.class, snapshot));
    }

    @Test
    void resetInvalidatesOldQuoteEvenWhenRoundedNightlyPriceIsUnchanged() throws Exception {
        LocalDate from = TODAY.plusDays(3), until = from.plusDays(3);
        result(prices(from, from.plusDays(1), 100001, false), owner, 200);
        JsonNode quote = result(bookingRequest("/api/bookings/quote", from, until, null), guest, 200);
        assertMoney(quote, "totalPrice", 300001);
        assertPrice(result(prices(from, until, null, false), owner, 200).get(0), null);
        assertMoney(assertSearch(from, until, true).get(0), "stayTotal", 300000);
        JsonNode error = result(bookingRequest("/api/bookings", from, until, 300001), guest, 409);
        assertEquals("CONCURRENT_UPDATE", error.path("code").asText());
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 62})
    void acceptsBothRangeLimitsStartingTodayInVietnam(int nights) throws Exception {
        LocalDate until = TODAY.plusDays(nights);
        String[] days = Collections.nCopies(nights, "BLOCKED").toArray(String[]::new);
        assertDays(result(write(TODAY, until, "BLOCKED"), owner, 200), TODAY, days);
        assertDays(result(read(TODAY, until), owner, 200), TODAY, days);
        assertDays(result(read(until, until.plusDays(1)), owner, 200), until, "OPEN");
    }

    @Test
    void rejectsPastEmptyReversedAndOverlongRanges() throws Exception {
        assertInvalidRange(TODAY.minusDays(1), TODAY);
        assertInvalidRange(TODAY, TODAY);
        assertInvalidRange(TODAY.plusDays(1), TODAY);
        assertInvalidRange(TODAY, TODAY.plusDays(63));
    }

    @Test
    void reservedIsReadOnly() throws Exception {
        LocalDate until = TODAY.plusDays(1);
        result(write(TODAY, until, "RESERVED"), owner, 400);
        assertDays(result(read(TODAY, until), owner, 200), TODAY, "OPEN");
    }

    private void assertInvalidRange(LocalDate from, LocalDate until) throws Exception {
        result(read(from, until), owner, 400);
        result(write(from, until, "BLOCKED"), owner, 400);
        result(prices(from, until, 150000, false), owner, 400);
    }

    private void assertPrice(JsonNode day, Integer custom) {
        assertMoney(day, "basePrice", 100000);
        assertMoney(day, "price", custom == null ? 100000 : custom);
        if (custom == null) assertTrue(day.path("customPrice").isNull(), day.toString());
        else assertMoney(day, "customPrice", custom);
    }

    private void assertMoney(JsonNode row, String field, int expected) {
        JsonNode amount = row.path(field);
        assertTrue(amount.isNumber(), field + " missing or nonnumeric in " + row);
        assertEquals(expected, new BigDecimal(amount.asText()).intValueExact(), field);
    }

    private void assertDays(JsonNode days, LocalDate from, String... states) {
        assertTrue(days.isArray());
        assertEquals(states.length, days.size());
        for (int i = 0; i < states.length; i++) {
            JsonNode day = days.get(i);
            assertEquals(from.plusDays(i).toString(), day.path("date").asText());
            assertEquals(states[i], day.path("state").asText(), "State on " + from.plusDays(i));
        }
    }

    private JsonNode assertSearch(LocalDate from, LocalDate until, boolean visible) throws Exception {
        JsonNode page = result(get("/api/accommodations").param("q", stay.toString()).param("guests", "2")
                .param("checkIn", from.toString()).param("checkOut", until.toString()), guest, 200);
        JsonNode rows = page.path("content");
        assertTrue(rows.isArray());
        assertEquals(visible ? 1 : 0, rows.size());
        if (visible) assertEquals(stay.toString(), rows.get(0).path("id").asText());
        return rows;
    }

    private MockHttpServletRequestBuilder read(LocalDate from, LocalDate until) {
        return get(CALENDAR, room).param("from", from.toString()).param("until", until.toString());
    }

    private MockHttpServletRequestBuilder write(LocalDate from, LocalDate until, String state) throws Exception {
        return put(CALENDAR, room).contentType("application/json").content(json.writeValueAsString(
                Map.of("from", from.toString(), "until", until.toString(), "state", state)));
    }

    private MockHttpServletRequestBuilder prices(LocalDate from, LocalDate until, Number price, boolean weekendsOnly) {
        return put(CALENDAR + "/prices", room).contentType("application/json").content("""
                {"from":"%s","until":"%s","price":%s,"weekendsOnly":%s}
                """.formatted(from, until, price, weekendsOnly));
    }

    private MockHttpServletRequestBuilder book(LocalDate from, LocalDate until) throws Exception {
        return bookingRequest("/api/bookings", from, until, null);
    }

    private MockHttpServletRequestBuilder bookingRequest(String path, LocalDate from, LocalDate until,
                                                        Integer expectedTotal) throws Exception {
        Map<String, Object> body = new HashMap<>(Map.of("accommodationId", stay, "roomId", room,
                "checkIn", from.toString(), "checkOut", until.toString(), "quantity", 1, "guests", 2));
        if (expectedTotal != null) body.put("expectedTotalPrice", expectedTotal);
        return post(path).contentType("application/json").content(json.writeValueAsString(body));
    }

    private JsonNode result(MockHttpServletRequestBuilder request, UUID user, int expected) throws Exception {
        if (user != null) {
            UserRole role = user.equals(guest) ? UserRole.CUSTOMER : UserRole.PARTNER;
            request.header("Authorization", "Bearer " + jwt.generateToken(user, user + "@example.test", role, 0));
        }
        var response = mvc.perform(request).andReturn().getResponse();
        assertEquals(expected, response.getStatus(), response.getContentAsString());
        // JDBC search and calendar queries must see pending JPA writes in this test transaction.
        if (expected == 200) entities.flush();
        JsonNode body = json.readTree(response.getContentAsString());
        return expected == 200 ? body.path("result") : body;
    }
}
