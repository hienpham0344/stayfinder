package io.github.hienpham0344.stayfinder.integration;

import io.github.hienpham0344.stayfinder.booking.service.StayRefundService;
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

import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@EnabledIfSystemProperty(named = "stayfinder.integration", matches = "true")
class StayActionsIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @jakarta.persistence.PersistenceContext jakarta.persistence.EntityManager em;
    @Autowired JsonMapper json;
    @Autowired JwtService jwt;
    @Autowired StayRefundService refunds;

    final UUID guest = UUID.randomUUID(), stranger = UUID.randomUUID(), owner = UUID.randomUUID(),
            other = UUID.randomUUID(), admin = UUID.randomUUID(), booking = UUID.randomUUID(),
            first = UUID.randomUUID(), second = UUID.randomUUID();
    final Map<UUID, UserRole> roles = Map.of(guest, UserRole.CUSTOMER, stranger, UserRole.CUSTOMER,
            owner, UserRole.PARTNER, other, UserRole.PARTNER, admin, UserRole.ADMIN);
    final String customer = "/api/bookings/" + booking;
    final String partner = "/api/partner/bookings/" + booking + "/stay";

    @BeforeEach
    void seed() {
        assertEquals("stayfinder_test", jdbc.queryForObject("select current_database()", String.class));
        roles.forEach((id, role) -> jdbc.update("""
                insert into users(id,full_name,email,role,created_at) values(?,'Tester',?,?,now())
                """, id, id + "@example.test", role.getValue()));
        UUID property = UUID.randomUUID(), snapshot = UUID.randomUUID();
        jdbc.update("insert into accommodations(id,partner_id,name,status,created_at) values(?,?,'Hotel','active',now())", property, owner);
        jdbc.update("insert into accommodation_snapshot(id,accommodation_id,name) values(?,?,'Hotel')", snapshot, property);
        jdbc.update("""
                insert into bookings(id,user_id,status,subtotal,total_price,created_at)
                values(?,?,'confirmed',200000,200000,now())
                """, booking, guest);
        for (UUID detail : new UUID[]{first, second}) {
            UUID room = UUID.randomUUID(), roomSnapshot = UUID.randomUUID();
            jdbc.update("insert into room(id,accommodation_id,name,price,status,capacity) values(?,?,'Unit',100000,'available',2)", room, property);
            jdbc.update("insert into room_snapshot(id,room_id,name,price) values(?,?,'Unit',100000)", roomSnapshot, room);
            jdbc.update("""
                    insert into booking_details(id,booking_id,accommodation_snapshot_id,room_snapshot_id,
                        check_in_date,check_out_date,quantity,guests,subtotal)
                    values(?,?,?,?,date '2099-01-01',date '2099-01-02',1,1,100000)
                    """, detail, booking, snapshot, roomSnapshot);
        }
        for (int amount : new int[]{150000,50000}) {
            jdbc.update("insert into payments(id,booking_id,amount,status,created_at) values(?,?,?,'success',now())",
                    UUID.randomUUID(), booking, amount);
        }
    }

    @Test void guestPartialThenFinalCancelUsesOnlyRemainingBalanceAcrossPayments() throws Exception {
        var quote = call(get(customer + "/cancel-quote"), guest, 200);
        assertEquals(2, quote.path("rooms").size());
        assertEquals(100000, quote.path("rooms").get(0).path("amount").asInt());
        call(post(customer + "/cancel-rooms").contentType("application/json")
                .content("{\"detailIds\":[\"" + first + "\"],\"refundAmount\":100000}"), guest, 200);
        assertEquals("confirmed", jdbc.queryForObject("select status from bookings where id=?", String.class, booking));
        em.flush();
        assertTrue(jdbc.queryForObject("select isempty(claim_window) from booking_details where id=?", Boolean.class, first));
        assertFalse(jdbc.queryForObject("select isempty(claim_window) from booking_details where id=?", Boolean.class, second));
        call(post(customer + "/cancel"), guest, 200);
        call(post(customer + "/cancel"), guest, 200);
        assertEquals(2, jdbc.queryForObject("""
                select count(*) from payments p where booking_id=? and p.amount=(
                    select sum(refund_due_amount) from payment_anomalies where payment_id=p.id)
                """, Integer.class, booking));
    }

    @Test void refundPendingHoldBlocksBothRolesAndScopesChangeRefund() throws Exception {
        UUID hold = UUID.randomUUID();
        jdbc.update("""
                insert into booking_change_holds(id,booking_id,detail_id,room_id,snapshot_id,
                    check_in,check_out,original_start,original_end,original_snapshot_id,delta,
                    subtotal,expires_at,created_at,status)
                select ?,booking_id,id,physical_room_id,room_snapshot_id,check_in_date,check_out_date,
                    check_in_date,check_out_date,room_snapshot_id,-50000,50000,'infinity',now(),'REFUND_PENDING'
                from booking_details where id=?
                """, hold, first);
        assertTrue(call(get(customer + "/cancel-quote"), guest, 200).path("changing").asBoolean());
        assertTrue(call(get(partner), owner, 200).path("changing").asBoolean());
        refunds.request(booking, first, BigDecimal.valueOf(50000), "ROOM_CHANGE");
        assertEquals("ROOM_CHANGE:" + hold, jdbc.queryForObject(
                "select distinct reason from stay_refund_allocations where detail_id=?", String.class, first));
        call(post(customer + "/cancel"), guest, 409);
    }

    @Test void staleQuoteCannotCancel() throws Exception {
        call(post(customer + "/cancel-rooms").contentType("application/json")
                .content("{\"detailIds\":[\"" + first + "\"],\"refundAmount\":1}"), guest, 409);
        assertEquals("EXPECTED", jdbc.queryForObject("select stay_status from booking_details where id=?", String.class, first));
    }

    @Test void operationReplayDoesNotReserveAgain() {
        String reason = "ROOM_CHANGE:" + UUID.randomUUID();
        refunds.request(booking, first, BigDecimal.valueOf(50000), reason);
        refunds.request(booking, first, BigDecimal.valueOf(50000), reason);
        assertEquals(50000, jdbc.queryForObject("select sum(amount) from stay_refund_allocations where detail_id=?", Integer.class, first));
    }

    @Test void incidentRefundAndNoticesAreScoped() throws Exception {
        call(post(partner).contentType("application/json")
                .content("{\"detailId\":\"" + second + "\",\"action\":\"INCIDENT\",\"note\":\"Leak\"}"), owner, 200);
        assertEquals(100000, jdbc.queryForObject("select sum(amount) from stay_refund_allocations where detail_id=?", Integer.class, second));
        assertEquals("EXPECTED", jdbc.queryForObject("select stay_status from booking_details where id=?", String.class, first));
        assertEquals("Leak", call(get("/api/bookings/stay-events"), guest, 200).get(0).path("note").asText());
        assertEquals(0, call(get("/api/bookings/stay-events"), stranger, 200).size());
        assertTrue(call(get("/api/admin/stay-events"), admin, 200).toString().contains(second.toString()));
    }

    @Test void foreignPartnerCannotAct() throws Exception {
        call(post(partner).contentType("application/json")
                .content("{\"detailId\":\"" + first + "\",\"action\":\"INCIDENT\",\"note\":\"Leak\"}"), other, 404);
        assertEquals(0, jdbc.queryForObject("select count(*) from stay_events where booking_id=?", Integer.class, booking));
    }

    @Test void otherCustomerCannotQuote() throws Exception {
        call(get(customer + "/cancel-quote"), stranger, 404);
    }

    @Test void guestCannotReadAdminFeed() throws Exception {
        call(get("/api/admin/stay-events"), guest, 403);
    }

    private JsonNode call(MockHttpServletRequestBuilder request, UUID id, int status) throws Exception {
        request.header("Authorization", "Bearer " + jwt.generateToken(id, id + "@example.test", roles.get(id), 0));
        var response = mvc.perform(request).andReturn().getResponse();
        assertEquals(status, response.getStatus(), response.getContentAsString());
        return json.readTree(response.getContentAsString()).path("result");
    }
}
