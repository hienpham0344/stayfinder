package io.github.hienpham0344.stayfinder.payment.settlement;

import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.security.JwtService;
import jakarta.persistence.EntityManager;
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

@SpringBootTest(properties = "stayfinder.settlement.commission-percent=10")
@AutoConfigureMockMvc
@Transactional
@EnabledIfSystemProperty(named = "stayfinder.integration", matches = "true")
class SettlementIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired EntityManager entities;
    @Autowired JdbcTemplate db;
    @Autowired JwtService jwt;
    @Autowired JsonMapper json;
    private final UUID partner = UUID.randomUUID(), other = UUID.randomUUID(), admin = UUID.randomUUID();
    private final UUID guest = UUID.randomUUID(), booking = UUID.randomUUID(), payment = UUID.randomUUID();
    private final String reference = UUID.randomUUID().toString();
    private final String proof = "https://example.test/proof/" + reference;
    private static final String MINE = "/api/partner/settlements";

    @BeforeEach
    void fixture() {
        assertEquals("stayfinder_test", db.queryForObject("select current_database()", String.class));
        for (UUID id : new UUID[]{partner, other, admin, guest}) {
            db.update("insert into users(id,full_name,email,role,created_at) values(?,'Test',?,?,now())",
                    id, id + "@example.test", role(id).name().toLowerCase(java.util.Locale.ROOT));
        }
        db.update("""
                insert into bookings(id,user_id,status,subtotal,discount_amount,promotion_discount_amount,total_price,created_at)
                values(?,?,'completed',300000,30000,30000,270000,now())
                """, booking, guest);
        db.update("insert into payments(id,booking_id,status,amount,created_at) values(?,?,'success',270000,now())",
                payment, booking);
        UUID detail = line(partner, "OUT", 90000);
        line(other, "EXPECTED", null);
        line(other, "CANCELLED", 90000);
        refund(detail, "INCIDENT", 10000);
        refund(detail, "ROOM_CHANGE:" + UUID.randomUUID(), 5000);
    }

    private UUID line(UUID owner, String status, Integer net) {
        UUID stay = UUID.randomUUID(), snapshot = UUID.randomUUID(), room = UUID.randomUUID();
        UUID roomSnapshot = UUID.randomUUID(), detail = UUID.randomUUID();
        db.update("insert into accommodations(id,partner_id,name,status,created_at) values(?,?,'Stay','active',now())", stay, owner);
        db.update("insert into room(id,accommodation_id,name,price,status,capacity) values(?,?,'Room',100000,'available',2)", room, stay);
        db.update("insert into accommodation_snapshot(id,accommodation_id,name) values(?,?,'Stay')", snapshot, stay);
        db.update("insert into room_snapshot(id,room_id,name,price) values(?,?,'Room',100000)", roomSnapshot, room);
        db.update("""
                insert into booking_details(id,booking_id,accommodation_snapshot_id,room_snapshot_id,
                    check_in_date,check_out_date,quantity,guests,subtotal,stay_status,net_amount)
                values(?,?,?,?,date '2020-01-31',date '2020-02-01',1,1,100000,?,?)
                """, detail, booking, snapshot, roomSnapshot, status, net);
        return detail;
    }

    private void refund(UUID detail, String reason, int amount) {
        UUID anomaly = UUID.randomUUID();
        db.update("""
                insert into payment_anomalies(id,payment_id,booking_id,reason,created_at,case_reason,case_status,refund_due_amount)
                values(?,?,?, ?,now(),'BOOKING_STAY_REFUND','REFUNDED',?)
                """, anomaly, payment, booking, reason, amount);
        db.update("""
                insert into stay_refund_allocations(booking_id,detail_id,reason,payment_id,anomaly_id,amount)
                values(?,?,?,?,?,?)
                """, booking, detail, reason, payment, anomaly, amount);
        db.update("""
                insert into payment_refunds(id,anomaly_id,amount,status,requested_by,refund_reference,settled_at,created_at,updated_at)
                values(?,?,?,'SUCCEEDED',?,?,now(),now(),now())
                """, UUID.randomUUID(), anomaly, amount, admin, anomaly.toString());
    }

    @Test
    void scopesRefundsAndIncludesLegacyCheckout() throws Exception {
        JsonNode rows = call(get(MINE).param("partnerId", other.toString()), partner, 200);
        assertEquals(1, rows.size());
        JsonNode row = rows.get(0);
        assertEquals(partner.toString(), row.path("partnerId").asText());
        assertEquals(10000, row.path("refunds").asInt());
        assertEquals(8000, row.path("commission").asInt());
        assertEquals(72000, row.path("payout").asInt());
        JsonNode legacy = call(get(MINE), other, 200).get(0);
        assertEquals(1, legacy.path("detailCount").asInt());
        assertEquals(81000, legacy.path("payout").asInt());
        call(get(MINE), guest, 403);
        call(get("/api/admin/settlements"), partner, 403);
        call(payout(partner, 72000, proof), partner, 403);
    }

    @Test
    void proofIsAuditedOnceAndCannotBeReused() throws Exception {
        assertEquals("PAID", call(payout(partner, 72000, proof), admin, 200).path("status").asText());
        entities.flush();
        assertEquals(proof, call(get(MINE), partner, 200).get(0).path("proofUrl").asText());
        assertFalse(call(get(MINE), other, 200).toString().contains(reference));
        call(payout(partner, 72000, proof), admin, 409);
        call(payout(other, 81000, proof), admin, 409);
        assertEquals(1, db.queryForObject("""
                select count(*) from audit_logs a join partner_settlements s on s.id = a.target_id
                where a.actor_id = ? and s.partner_id = ? and a.action = 'PARTNER_PAYOUT_RECORDED'
                """, Integer.class, admin, partner));
    }

    @Test
    void rejectsInvalidEvidenceAndStaleTotals() throws Exception {
        call(payout(partner, 72000, "file:///proof"), admin, 400);
        call(payout(partner, 81000, proof), admin, 409);
        assertEquals(0, db.queryForObject("select count(*) from partner_settlements where partner_id=?", Integer.class, partner));
    }

    private MockHttpServletRequestBuilder payout(UUID owner, int amount, String url) {
        return post("/api/admin/settlements/" + owner + "/payout").contentType("application/json")
                .content("""
                        {"expectedPayout":%d,"transferReference":"%s","proofUrl":"%s"}
                        """.formatted(amount, reference, url));
    }

    private UserRole role(UUID id) {
        return id.equals(admin) ? UserRole.ADMIN : id.equals(guest) ? UserRole.CUSTOMER : UserRole.PARTNER;
    }

    private JsonNode call(MockHttpServletRequestBuilder request, UUID id, int status) throws Exception {
        request.param("month", "2020-02").header("Authorization", "Bearer " + jwt.generateToken(id, id + "@example.test", role(id), 0));
        var response = mvc.perform(request).andReturn().getResponse();
        assertEquals(status, response.getStatus(), response.getContentAsString());
        return json.readTree(response.getContentAsString()).path("result");
    }
}
