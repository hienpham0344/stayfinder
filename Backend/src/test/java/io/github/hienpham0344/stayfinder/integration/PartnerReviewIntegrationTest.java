package io.github.hienpham0344.stayfinder.integration;

import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.security.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/** PostgreSQL-backed API checks; fixtures are unique and rolled back after each test. */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@EnabledIfSystemProperty(named = "stayfinder.integration", matches = "true")
class PartnerReviewIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired JsonMapper json;
    @Autowired JwtService jwt;
    private final UUID partner = UUID.randomUUID(), other = UUID.randomUUID(), guest = UUID.randomUUID(), admin = UUID.randomUUID();
    private final UUID stay = UUID.randomUUID(), otherStay = UUID.randomUUID(), review = UUID.randomUUID();
    private final UUID hidden = UUID.randomUUID(), foreign = UUID.randomUUID();

    @BeforeEach
    void fixture() {
        if (!"stayfinder_test".equals(jdbc.queryForObject("select current_database()", String.class)))
            throw new IllegalStateException("Refusing fixture outside stayfinder_test");
        for (UUID id : new UUID[]{partner, other, guest, admin}) {
            String role = id.equals(guest) ? "customer" : id.equals(admin) ? "admin" : "partner";
            jdbc.update("insert into users(id,full_name,email,role,created_at) values(?,? ,?,?,current_timestamp)",
                    id, id.equals(guest) ? "Khách thử nghiệm" : "Owner", id + "@example.test", role);
        }
        jdbc.update("insert into accommodations(id,partner_id,name,status,created_at) values(?,?,'Owned stay','active',current_timestamp)", stay, partner);
        jdbc.update("insert into accommodations(id,partner_id,name,status,created_at) values(?,?,'Other stay','active',current_timestamp)", otherStay, other);
        UUID booking = UUID.randomUUID(), accommodationSnapshot = UUID.randomUUID(), room = UUID.randomUUID(), roomSnapshot = UUID.randomUUID();
        jdbc.update("insert into room(id,accommodation_id,name,price,status,capacity) values(?,?,'Live room',100000,'available',2)", room, stay);
        jdbc.update("insert into bookings(id,user_id,status,subtotal,total_price,created_at) values(?,?,'completed',100000,100000,current_timestamp)", booking, guest);
        jdbc.update("insert into accommodation_snapshot(id,accommodation_id,name) values(?,?,'Snapshot stay')", accommodationSnapshot, stay);
        jdbc.update("insert into room_snapshot(id,room_id,name,price) values(?,?,'Snapshot room',100000)", roomSnapshot, room);
        jdbc.update("insert into booking_details(id,booking_id,accommodation_snapshot_id,room_snapshot_id,check_in_date,check_out_date,quantity,guests,subtotal) "
                + "values(?,?,?,?,date '2026-01-01',date '2026-01-02',1,1,100000)", UUID.randomUUID(), booking, accommodationSnapshot, roomSnapshot);
        jdbc.update("insert into reviews(id,user_id,booking_id,accommodation_id,rating,comment,created_at) values(?,?,?,?,5,'Good',current_timestamp)", review, guest, booking, stay);
        jdbc.update("insert into reviews(id,user_id,accommodation_id,rating,comment,hidden,created_at) values(?,?,?,1,'Hidden',true,current_timestamp)", hidden, guest, stay);
        jdbc.update("insert into reviews(id,user_id,accommodation_id,rating,comment,created_at) values(?,?,?,2,'Foreign',current_timestamp)", foreign, guest, otherStay);
    }

    @Test
    void pagedRowsFiltersAndStatisticsAreOwnerScopedAndIncludeSnapshotRoomName() throws Exception {
        JsonNode page = result(get("/api/partner/reviews").param("size", "1"), partner, 200);
        assertEquals(2, page.path("totalElements").asLong());
        assertEquals(1, page.path("content").size());
        JsonNode filtered = result(get("/api/partner/reviews").param("rating", "5").param("replied", "false"), partner, 200);
        assertEquals(1, filtered.path("totalElements").asLong());
        assertEquals("Snapshot room", filtered.path("content").get(0).path("roomName").asText());
        assertEquals("Khách thử nghiệm", filtered.path("content").get(0).path("guestName").asText());
        assertEquals(0, result(get("/api/partner/reviews").param("accommodationId", otherStay.toString()), partner, 200).path("totalElements").asLong());
        JsonNode stats = result(get("/api/partner/reviews/statistics"), partner, 200);
        assertEquals(1, stats.path("totalReviews").asLong());
        assertEquals(5, stats.path("averageRating").asDouble());
        assertEquals(1, stats.path("hiddenCount").asLong());
        assertEquals(1, stats.path("satisfiedCount").asLong());
        assertEquals(1, stats.path("unrepliedCount").asLong());
    }

    @Test
    void replyPersistsPubliclyAndVersionAndModerationProtectIt() throws Exception {
        JsonNode saved = result(reply(review, "Thank you", 0), partner, 200);
        assertEquals("Thank you", saved.path("reply").asText());
        assertEquals(1, saved.path("version").asLong());
        JsonNode publicRows = result(get("/api/accommodations/" + stay + "/reviews/page"), null, 200);
        assertEquals(1, publicRows.path("totalElements").asLong());
        assertEquals("Thank you", publicRows.path("content").get(0).path("reply").asText());
        assertFalse(publicRows.path("content").get(0).path("repliedAt").isNull());
        result(reply(review, "Stale overwrite", 0), partner, 409);
        JsonNode moderated = result(post("/api/admin/reviews/" + review + "/moderation").contentType("application/json")
                .content("{\"hidden\":true,\"version\":1,\"reason\":\"Test moderation\"}"), admin, 200);
        assertEquals("Thank you", moderated.path("reply").asText(), "Admin sees the Partner reply being moderated");
        result(reply(review, "Hidden overwrite", 2), partner, 409);
        assertEquals(0, result(get("/api/accommodations/" + stay + "/reviews/page"), null, 200).path("totalElements").asLong());
        assertEquals("Thank you", jdbc.queryForObject("select reply from reviews where id=?", String.class, review));
        result(post("/api/admin/reviews/" + review + "/moderation").contentType("application/json")
                .content("{\"hidden\":false,\"version\":2,\"reason\":\"Restore test review\"}"), admin, 200);
        assertEquals("Updated reply", result(reply(review, "Updated reply", 3), partner, 200).path("reply").asText());
        assertEquals(1, result(get("/api/partner/reviews").param("replied", "true"), partner, 200).path("totalElements").asLong());
    }

    @Test
    void realSecurityChainAndOwnershipRejectForbiddenReadersAndWriters() throws Exception {
        result(get("/api/partner/reviews"), null, 401);
        result(get("/api/partner/reviews"), guest, 403);
        result(get("/api/partner/reviews/statistics"), guest, 403);
        result(reply(review, "Forbidden", 0), guest, 403);
        result(reply(review, "Wrong owner", 0), other, 404);
        result(reply(foreign, "Wrong owner", 0), partner, 404);
        result(reply(hidden, "Hidden", 0), partner, 409);
        result(reply(review, " ", 0), partner, 400);
        result(get("/api/partner/reviews").param("rating", "6"), partner, 400);
        assertNull(jdbc.queryForObject("select reply from reviews where id=?", String.class, review));
    }

    private MockHttpServletRequestBuilder reply(UUID id, String reply, long version) throws Exception {
        return put("/api/partner/reviews/" + id + "/reply").contentType("application/json")
                .content(json.writeValueAsString(java.util.Map.of("reply", reply, "version", version)));
    }

    private JsonNode result(MockHttpServletRequestBuilder request, UUID user, int expected) throws Exception {
        if (user != null) {
            UserRole role = user.equals(guest) ? UserRole.CUSTOMER : user.equals(admin) ? UserRole.ADMIN : UserRole.PARTNER;
            request.header("Authorization", "Bearer " + jwt.generateToken(user, user + "@example.test", role, 0));
        }
        var response = mvc.perform(request).andReturn().getResponse();
        JsonNode body = json.readTree(response.getContentAsString());
        assertEquals(expected, response.getStatus(), "Response code=" + body.path("code").asText());
        return body.path("result");
    }
}
