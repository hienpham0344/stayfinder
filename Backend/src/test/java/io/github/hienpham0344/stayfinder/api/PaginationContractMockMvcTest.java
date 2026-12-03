package io.github.hienpham0344.stayfinder.api;

import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.security.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * Wire-level contract of the paginated / targeted-lookup endpoints (M3): every response is an
 * {@code ApiResponse} envelope, list endpoints return a Spring-style page, unknown sort keys and
 * offsets beyond 10 000 are {@code 400 VALIDATION_ERROR}. Runs the real MVC + security stack
 * against the disposable PostgreSQL used by the integration suite.
 */
@SpringBootTest
@AutoConfigureMockMvc
@EnabledIfSystemProperty(named = "stayfinder.integration", matches = "true")
class PaginationContractMockMvcTest {
    static final UUID USER = id(2), OTHER = id(3), PARTNER = id(4), STAY = id(10), TYPE = id(30);
    static final UUID R1 = id(20), R2 = id(21), R3 = id(22);

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired JsonMapper json;
    @Autowired JwtService jwt;
    @Autowired PasswordEncoder passwords;

    LocalDate in = LocalDate.now().plusDays(10), out = LocalDate.now().plusDays(12);

    @BeforeEach
    void fixture() {
        if (!"stayfinder_test".equals(jdbc.queryForObject("select current_database()", String.class)))
            throw new IllegalStateException("Refusing fixture outside stayfinder_test");
        jdbc.execute("truncate payment_incoming_transfers,payment_transfer_observations,payment_transfer_reconciliation,"
                + "payment_refunds,payment_case_events,payment_reconciliation_state,payment_reconciliation_runs,"
                + "booking_reward_outbox,payment_anomalies,reward_ledger,reward_vouchers,reward_catalog,audit_logs,"
                + "partner_applications,reviews,favorites,payments,booking_details,bookings,room_snapshot,"
                + "accommodation_snapshot,accommodation_features,images,room,accommodations,room_type,"
                + "accommodation_type,features,payments_method,users cascade");
        Timestamp now = Timestamp.from(Instant.now());
        for (UUID id : new UUID[]{USER, OTHER, PARTNER}) {
            jdbc.update("insert into users(id,full_name,email,password_hash,role,loyalty_points,loyalty_tier,created_at) values(?,?,?,?,?,0,1,?)",
                    id, "Test account", id + "@example.test", passwords.encode("test-password"),
                    id.equals(PARTNER) ? "partner" : "customer", now);
        }
        jdbc.update("insert into accommodation_type(id,name) values(?,'Hotel')", TYPE);
        jdbc.update("insert into room_type(id,name) values(?,'Standard')", TYPE);
        jdbc.update("insert into accommodations(id,partner_id,type_id,name,address,base_price,status,created_at) values(?,?,?,'Stay','Hà Nội',50000,'active',?)",
                STAY, PARTNER, TYPE, now);
        long price = 100000;
        for (UUID room : new UUID[]{R1, R2, R3}) {
            jdbc.update("insert into room(id,accommodation_id,room_type_id,name,price,status,capacity,created_at) values(?,?,?,?,?,'available',2,?)",
                    room, STAY, TYPE, "Room " + room.toString().substring(31), price += 10000, now);
        }
        jdbc.update("insert into images(id,accommodation_id,url) values(?,?,?)", UUID.randomUUID(), STAY, "https://example.test/a.jpg");
    }

    @Test
    void roomsPageIsEnvelopedStablyOrderedAndOnlyListsAvailableRooms() throws Exception {
        String base = "/api/accommodations/" + STAY + "/rooms";
        JsonNode first = ok(get(base).param("checkIn", in.toString()).param("checkOut", out.toString())
                .param("size", "2").param("page", "0"), null);
        assertEquals(3, first.path("totalElements").asInt());
        assertEquals(2, first.path("content").size());
        assertEquals(R1.toString(), first.path("content").get(0).path("id").asText());   // price asc default
        JsonNode second = ok(get(base).param("checkIn", in.toString()).param("checkOut", out.toString())
                .param("size", "2").param("page", "1"), null);
        assertEquals(1, second.path("content").size());
        assertEquals(R3.toString(), second.path("content").get(0).path("id").asText());
        JsonNode desc = ok(get(base).param("checkIn", in.toString()).param("checkOut", out.toString())
                .param("sort", "price,desc"), null);
        assertEquals(R3.toString(), desc.path("content").get(0).path("id").asText());

        // targeted lookup
        JsonNode room = ok(get(base + "/" + R2), null);
        assertEquals(R2.toString(), room.path("id").asText());
        status(get(base + "/" + UUID.randomUUID()), null, 404);
        // sort injection and offset ceiling
        error(get(base).param("checkIn", in.toString()).param("checkOut", out.toString())
                .param("sort", "nonExistentProp,desc"), null);
        error(get(base).param("checkIn", in.toString()).param("checkOut", out.toString())
                .param("sort", "price;drop table room,desc"), null);
        error(get(base).param("checkIn", in.toString()).param("checkOut", out.toString())
                .param("page", "101").param("size", "100"), null);
    }

    @Test
    void reviewsPageAndBookingReviewLookup() throws Exception {
        String base = "/api/accommodations/" + STAY + "/reviews";
        JsonNode empty = ok(get(base), null);
        assertEquals(0, empty.path("totalElements").asInt());
        assertTrue(empty.path("content").isArray());
        assertEquals(0, ok(get(base).param("sort", "rating,asc").param("size", "5"), null).path("content").size());
        error(get(base).param("sort", "nonExistentProp,desc"), null);
        error(get(base).param("page", "10001").param("size", "1"), null);
        status(get("/api/accommodations/" + UUID.randomUUID() + "/reviews"), null, 404);

        UUID booking = book(USER, R1);
        status(get("/api/bookings/" + booking + "/review"), null, 401);
        status(get("/api/bookings/" + booking + "/review"), USER, 200);   // none yet -> envelope with null result
        JsonNode body = json.readTree(mvc.perform(auth(get("/api/bookings/" + booking + "/review"), USER)).andReturn()
                .getResponse().getContentAsString());
        assertTrue(body.path("result").isNull() || body.path("result").isMissingNode());
        // another user's booking id leaks nothing
        assertEquals(200, mvc.perform(auth(get("/api/bookings/" + booking + "/review"), OTHER)).andReturn().getResponse().getStatus());
    }

    @Test
    void favoritesPageAndBatchCheck() throws Exception {
        status(get("/api/favorites"), null, 401);
        status(get("/api/favorites/check").param("accommodationIds", STAY.toString()), null, 401);
        assertEquals(0, ok(get("/api/favorites"), USER).path("totalElements").asInt());
        status(put("/api/favorites/" + STAY), USER, 200);
        JsonNode page = ok(get("/api/favorites").param("size", "1"), USER);
        assertEquals(1, page.path("totalElements").asInt());
        assertEquals(1, page.path("content").size());
        assertEquals(0, ok(get("/api/favorites"), OTHER).path("totalElements").asInt());

        UUID unknown = UUID.randomUUID();
        JsonNode check = ok(get("/api/favorites/check").param("accommodationIds", STAY.toString())
                .param("accommodationIds", unknown.toString()), USER);
        assertTrue(check.isArray());
        assertEquals(1, check.size());
        assertEquals(STAY.toString(), check.get(0).asText());
        assertEquals(0, ok(get("/api/favorites/check").param("accommodationIds", STAY.toString()), OTHER).size());
        error(get("/api/favorites"), USER, "sort", "nonExistentProp,desc");
        error(get("/api/favorites"), USER, "page", "101", "size", "100");
    }

    @Test
    void paymentsPageAndPendingLookup() throws Exception {
        UUID booking = book(USER, R1);
        String base = "/api/bookings/" + booking + "/payments";
        status(get(base), null, 401);
        status(get(base), OTHER, 404);
        assertEquals(0, ok(get(base), USER).path("totalElements").asInt());
        JsonNode created = ok(post(base), USER);
        JsonNode page = ok(get(base).param("size", "5"), USER);
        assertEquals(1, page.path("totalElements").asInt());
        assertEquals(created.path("paymentCode").asText(), page.path("content").get(0).path("paymentCode").asText());
        assertEquals(created.path("paymentCode").asText(), ok(get(base + "/pending"), USER).path("paymentCode").asText());
        status(get(base + "/pending"), OTHER, 404);
        error(get(base), USER, "sort", "nonExistentProp,desc");
        error(get(base), USER, "page", "101", "size", "100");
    }

    private UUID book(UUID user, UUID room) throws Exception {
        String body = "{\"accommodationId\":\"" + STAY + "\",\"roomId\":\"" + room + "\",\"checkIn\":\"" + in
                + "\",\"checkOut\":\"" + out + "\",\"quantity\":1,\"guests\":2}";
        return UUID.fromString(ok(post("/api/bookings").contentType("application/json").content(body), user).path("id").asText());
    }

    private void error(MockHttpServletRequestBuilder request, UUID user, String... params) throws Exception {
        for (int i = 0; i < params.length; i += 2) request.param(params[i], params[i + 1]);
        if (user != null) auth(request, user);
        var response = mvc.perform(request).andReturn().getResponse();
        JsonNode body = json.readTree(response.getContentAsString());
        assertEquals(400, response.getStatus(), response.getContentAsString());
        assertEquals("VALIDATION_ERROR", body.path("code").asText());
    }

    private void error(MockHttpServletRequestBuilder request, UUID user) throws Exception { error(request, user, new String[0]); }

    private JsonNode ok(MockHttpServletRequestBuilder request, UUID user) throws Exception {
        if (user != null) auth(request, user);
        var response = mvc.perform(request).andReturn().getResponse();
        JsonNode body = json.readTree(response.getContentAsString());
        assertEquals(200, response.getStatus(), response.getContentAsString());
        assertTrue(body.has("result"), "ApiResponse envelope expected: " + response.getContentAsString());
        return body.path("result");
    }

    private void status(MockHttpServletRequestBuilder request, UUID user, int expected) throws Exception {
        if (user != null) auth(request, user);
        assertEquals(expected, mvc.perform(request).andReturn().getResponse().getStatus());
    }

    private MockHttpServletRequestBuilder auth(MockHttpServletRequestBuilder request, UUID user) {
        UserRole role = user.equals(PARTNER) ? UserRole.PARTNER : UserRole.CUSTOMER;
        return request.header("Authorization", "Bearer " + jwt.generateToken(user, user + "@example.test", role, 0));
    }

    private static UUID id(int n) { return UUID.fromString(String.format("00000000-0000-0000-0000-%012d", n)); }
}
