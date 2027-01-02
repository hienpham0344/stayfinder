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
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@EnabledIfSystemProperty(named = "stayfinder.integration", matches = "true")
class SuspensionIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired JsonMapper json;
    @Autowired JwtService jwt;
    @Autowired EntityManager entities;

    private final UUID guest = UUID.randomUUID(), admin = UUID.randomUUID();
    private final UUID owner = UUID.randomUUID(), host = UUID.randomUUID();
    private final UUID source = UUID.randomUUID(), destination = UUID.randomUUID();
    private final UUID booking = UUID.randomUUID(), detail = UUID.randomUUID();
    private final Map<UUID, UserRole> roles = Map.of(guest, UserRole.CUSTOMER, admin, UserRole.ADMIN,
            owner, UserRole.PARTNER, host, UserRole.PARTNER);
    private final String endpoint = "/api/admin/accommodations/" + source + "/suspension";
    private UUID originalRoom;

    @BeforeEach
    void seed() {
        assertEquals("stayfinder_test", jdbc.queryForObject("select current_database()", String.class));
        roles.forEach((id, role) -> jdbc.update("""
                insert into users(id,full_name,email,role,created_at) values(?,'Tester',?,?,now())
                """, id, id + "@example.test", role.getValue()));
        Map.of(source, owner, destination, host).forEach((id, partner) -> jdbc.update("""
                insert into accommodations(id,partner_id,name,address,base_price,status,created_at)
                values(?,?,?,'Hanoi',100000,'active',now())
                """, id, partner, "Hotel " + id));
        originalRoom = room(source, 100000, 2);
    }

    private UUID room(UUID property, int price, int capacity) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into room(id,accommodation_id,name,price,status,capacity,created_at)
                values(?,?,'Unit',?,'available',?,now())
                """, id, property, price, capacity);
        return id;
    }

    private void reserve(boolean paid) {
        UUID propertySnapshot = UUID.randomUUID(), roomSnapshot = UUID.randomUUID();
        jdbc.update("insert into accommodation_snapshot(id,accommodation_id,name) values(?,?,'Hotel')",
                propertySnapshot, source);
        jdbc.update("insert into room_snapshot(id,room_id,name,price) values(?,?,'Unit',100000)",
                roomSnapshot, originalRoom);
        jdbc.update("""
                insert into bookings(id,user_id,status,subtotal,discount_amount,promotion_discount_amount,total_price,created_at,expires_at)
                values(?,?,?,200000,20000,20000,180000,now(),now()+interval '15 minutes')
                """, booking, guest, paid ? "confirmed" : "pending");
        jdbc.update("""
                insert into booking_details(id,booking_id,accommodation_snapshot_id,room_snapshot_id,
                    check_in_date,check_out_date,quantity,guests,subtotal,net_amount)
                values(?,?,?,?,current_date+30,current_date+32,1,2,200000,180000)
                """, detail, booking, propertySnapshot, roomSnapshot);
        if (paid) {
            jdbc.update("insert into payments(id,booking_id,amount,status,created_at) values(?,?,180000,'success',now())",
                    UUID.randomUUID(), booking);
        }
    }

    @Test
    void keepPreservesPaidStayAndStopsNewSales() throws Exception {
        reserve(true);
        var preview = impact();
        assertEquals(1, preview.path("affectedDetailCount").asInt());
        assertEquals(200000, preview.path("affectedSubtotal").asInt());
        assertEquals(180000, preview.path("affectedNetAmount").asInt());
        assertEquals(booking.toString(), preview.at("/futureBookings/0/bookingId").asString());
        assertEquals(guest.toString(), preview.at("/futureBookings/0/userId").asString());
        assertEquals(detail.toString(), preview.at("/futureBookings/0/affectedDetails/0/detailId").asString());
        apply(preview, "KEEP");
        assertPaidStay(source, originalRoom);
        LocalDate arrival = LocalDate.now().plusDays(7);
        call(post("/api/bookings").contentType("application/json").content(json.writeValueAsString(Map.of(
                "accommodationId", source, "roomId", originalRoom, "quantity", 1, "guests", 2,
                "checkIn", arrival.toString(), "checkOut", arrival.plusDays(1).toString()))), guest, 404);
    }

    @ParameterizedTest
    @ValueSource(ints = {50000, 150000})
    void transferChangesPartnerAndRoomWithoutRepricing(int price) throws Exception {
        reserve(true);
        room(destination, 100000, 1);
        block(room(destination, 100000, 2));
        UUID eligible = room(destination, price, 2);
        String stay = "/api/partner/bookings/" + booking + "/stay";
        call(get(stay), owner, 200);
        apply(impact(), "TRANSFER");
        assertPaidStay(destination, eligible);
        assertNotice("transfer");
        assertEquals(detail.toString(), call(get(stay), host, 200).at("/rooms/0/detailId").asString());
        call(get(stay), owner, 404);
    }

    @Test
    void blockedSecondNightRejectsTransferWithoutMovingStayOrNotifyingGuest() throws Exception {
        reserve(true);
        block(room(destination, 100000, 2));
        call(decision(impact(), "TRANSFER"), admin, 409);
        assertStatus("active");
        assertPaidStay(source, originalRoom);
        assertEquals(0, count("select count(*) from inbox where booking_id=? and event_key like 'suspension:%'", booking));
    }

    @Test
    void pendingCancellationReleasesRoomWithoutRefund() throws Exception {
        reserve(false);
        apply(impact(), "CANCEL");
        assertCancelled();
        assertNoRefund();
    }

    @Test
    void confirmedCancellationRequestsOnlyAgreedNetAmount() throws Exception {
        reserve(true);
        apply(impact(), "CANCEL");
        assertCancelled();
        assertEquals(1, count("select count(*) from stay_refund_allocations where booking_id=?", booking));
        assertEquals(1, count("""
                select count(*) from stay_refund_allocations a
                join payment_refunds r on r.anomaly_id=a.anomaly_id
                join payments p on p.id=a.payment_id
                where a.booking_id=? and a.detail_id=? and a.reason='SUSPENSION'
                  and a.amount=180000 and r.amount=180000 and r.status='REQUESTED'
                  and p.booking_id=a.booking_id and p.status='success'
                """, booking, detail));
    }

    @Test
    void newBookingInvalidatesImpactEvenWithSameAccommodationVersion() throws Exception {
        var old = impact();
        assertEquals(0, old.path("affectedDetailCount").asInt());
        reserve(true);
        var current = impact();
        assertEquals(old.at("/accommodation/version"), current.at("/accommodation/version"));
        assertNotEquals(old.path("impactKey"), current.path("impactKey"));
        call(decision(old, "CANCEL"), admin, 409);
        assertStatus("active");
        assertPaidStay(source, originalRoom);
    }

    @Test
    void missingImpactKeyCannotSuspend() throws Exception {
        var preview = impact();
        call(put(endpoint).contentType("application/json").content(json.writeValueAsString(Map.of(
                "decision", "KEEP", "reason", "Reviewed", "expectedVersion", preview.at("/accommodation/version").asLong()))),
                admin, 400);
        assertStatus("active");
    }

    @ParameterizedTest
    @ValueSource(strings = {"pending", "inactive"})
    void onlyActivePropertiesCanBeSuspended(String status) throws Exception {
        var preview = impact();
        jdbc.update("update accommodations set status=? where id=?", status, source);
        call(decision(preview, "KEEP"), admin, 409);
        assertStatus(status);
    }

    @Test
    void neitherCustomerNorPropertyOwnerCanPreviewOrDecide() throws Exception {
        reserve(true);
        var preview = impact();
        for (UUID actor : new UUID[]{guest, owner}) {
            call(get(endpoint + "-impact"), actor, 403);
            call(decision(preview, "CANCEL"), actor, 403);
        }
        assertStatus("active");
        assertPaidStay(source, originalRoom);
    }

    private void block(UUID room) {
        jdbc.update("insert into room_calendar(room_id,night,state,changed_by) values(?,current_date+31,'BLOCKED',?)",
                room, host);
    }

    private JsonNode impact() throws Exception {
        var result = call(get(endpoint + "-impact"), admin, 200);
        assertEquals(source.toString(), result.at("/accommodation/id").asString());
        assertTrue(result.at("/accommodation/version").isIntegralNumber());
        assertTrue(result.path("impactKey").isString());
        assertFalse(result.path("impactKey").asString().isBlank());
        return result;
    }

    private MockHttpServletRequestBuilder decision(JsonNode preview, String action) throws Exception {
        Map<String, Object> body = new HashMap<>(Map.of("decision", action, "reason", "Reviewed",
                "expectedVersion", preview.at("/accommodation/version").asLong(),
                "impactKey", preview.path("impactKey").asString()));
        if ("TRANSFER".equals(action)) body.put("replacementAccommodationId", destination);
        return put(endpoint).contentType("application/json").content(json.writeValueAsString(body));
    }

    private void apply(JsonNode preview, String action) throws Exception {
        var result = call(decision(preview, action), admin, 200);
        assertEquals(action, result.path("decision").asString());
        assertEquals(source.toString(), result.path("accommodationId").asString());
        assertEquals("INACTIVE", result.path("status").asString());
        assertEquals(1, result.path("affectedDetailCount").asInt());
        entities.flush();
        entities.clear();
        assertStatus("inactive");
    }

    private void assertStatus(String status) {
        assertEquals(status, jdbc.queryForObject("select status from accommodations where id=?", String.class, source));
    }

    private void assertPaidStay(UUID property, UUID room) {
        assertEquals(1, count("""
                select count(*) from bookings b join booking_details d on d.booking_id=b.id
                join accommodation_snapshot a on a.id=d.accommodation_snapshot_id
                join room_snapshot r on r.id=d.room_snapshot_id
                where b.id=? and b.user_id=? and b.status='confirmed' and d.id=?
                  and a.accommodation_id=? and r.room_id=? and d.physical_room_id=r.room_id
                  and d.stay_status='EXPECTED' and not isempty(d.claim_window)
                  and b.subtotal=200000 and b.total_price=180000 and d.subtotal=200000 and d.net_amount=180000
                """, booking, guest, detail, property, room));
        assertEquals(1, count("select count(*) from payments where booking_id=?", booking));
        assertEquals(1, count("select count(*) from payments where booking_id=? and status='success' and amount=180000", booking));
        assertNoRefund();
    }

    private void assertNoRefund() {
        assertEquals(0, count("select count(*) from stay_refund_allocations where booking_id=?", booking));
        assertEquals(0, count("select count(*) from payment_anomalies where booking_id=? and refund_due_amount>0", booking));
    }

    private void assertCancelled() {
        assertEquals(1, count("""
                select count(*) from bookings b join booking_details d on d.booking_id=b.id
                where b.id=? and b.status='cancelled' and d.id=? and d.stay_status='CANCELLED'
                  and isempty(d.claim_window)
                """, booking, detail));
        assertNotice("cancel");
    }

    private void assertNotice(String action) {
        assertEquals(java.util.List.of(guest), jdbc.queryForList(
                "select recipient from inbox where booking_id=? and event_key like ? and body like ?",
                UUID.class, booking, "suspension:" + source + ":%:" + booking,
                action.equals("transfer") ? "%chuyển đến%" : "%đã hủy%"));
    }

    private int count(String sql, Object... args) {
        return jdbc.queryForObject(sql, Integer.class, args);
    }

    private JsonNode call(MockHttpServletRequestBuilder request, UUID actor, int status) throws Exception {
        request.header("Authorization", "Bearer " + jwt.generateToken(actor, actor + "@example.test", roles.get(actor), 0));
        var response = mvc.perform(request).andReturn().getResponse();
        assertEquals(status, response.getStatus(), response.getContentAsString());
        return status == 200 ? json.readTree(response.getContentAsString()).path("result") : null;
    }
}
