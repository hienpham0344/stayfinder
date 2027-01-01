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
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@EnabledIfSystemProperty(named = "stayfinder.integration", matches = "true")
class PaymentReceiptIntegrationTest {
    @Autowired jakarta.persistence.EntityManager persistence;
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired JwtService jwt;
    @Autowired JsonMapper json;
    private final UUID owner = UUID.randomUUID(), booking = UUID.randomUUID(), payment = UUID.randomUUID();

    private void user(UUID id, UserRole role) {
        jdbc.update("insert into users(id,full_name,email,role,created_at) values(?,?,?,?,now())",
                id, "Đỗ An", id + "@example.test", role.getValue());
    }

    @BeforeEach
    void fixture() {
        assertEquals("stayfinder_test", jdbc.queryForObject("select current_database()", String.class));
        user(owner, UserRole.CUSTOMER);
        jdbc.update("""
                insert into bookings(id,user_id,status,subtotal,promotion_code,promotion_discount_amount,
                    reward_discount_amount,discount_amount,total_price,created_at)
                values(?,?,'completed',130000,'STAY',20000,10000,30000,100000,now())
                """, booking, owner);
        jdbc.update("""
                insert into payments(id,booking_id,amount,status,transaction_id,created_at)
                values(?,?,100000,'success',?,now())
                """, payment, booking, "private-scope-" + payment);
    }

    private String request(UUID id, UserRole role, int status) throws Exception {
        var req = get("/api/bookings/{bookingId}/receipt", booking);
        if (id != null) req.header("Authorization", "Bearer " + jwt.generateToken(id, id + "@example.test", role, 0));
        var response = mvc.perform(req).andReturn().getResponse();
        assertEquals(status, response.getStatus());
        if (status == 200) assertTrue(response.getHeader("Cache-Control").contains("no-store"));
        var body = json.readTree(response.getContentAsByteArray());
        return body.path(status == 200 ? "result" : "code").asText();
    }

    @Test
    void rejectsAnonymousAndEveryNonOwnerIncludingStaff() throws Exception {
        request(null, null, 401);
        for (UserRole role : UserRole.values()) {
            UUID other = UUID.randomUUID();
            user(other, role);
            assertEquals("BOOKING_NOT_FOUND", request(other, role, 404));
        }
    }

    @Test
    void legacySuccessCountsOnceButUnpaidAttemptHasNoReceipt() throws Exception {
        assertTrue(request(owner, UserRole.CUSTOMER, 200).contains("Tổng đã nhận: 100.000 VND"));
        jdbc.update("update payments set status='pending',transaction_id=null where id=?", payment);
        persistence.clear();
        assertEquals("PAYMENT_NOT_FOUND", request(owner, UserRole.CUSTOMER, 404));
    }

    @Test
    void overpaymentAndRefundAreDistinctFromTheDiscountedPrice() throws Exception {
        UUID transfer = UUID.randomUUID(), anomaly = UUID.randomUUID(), refund = UUID.randomUUID();
        UUID admin = UUID.randomUUID();
        user(admin, UserRole.ADMIN);
        jdbc.update("""
                insert into payment_incoming_transfers(id,provider,provider_scope,provider_tx_id,source_tx_id,
                    account_number,amount,currency,transfer_type,source,payload_hash,created_at)
                values(?,'SEPAY','test',?,'source','private-account',115000,'VND','IN','WEBHOOK',repeat('a',64),now())
                """, transfer, transfer.toString());
        jdbc.update("""
                insert into payment_transfer_reconciliation(transfer_id,disposition,identity_verified,
                    matched_payment_id,applied_amount,next_attempt_at,updated_at)
                values(?,'APPLIED',true,?,100000,now(),now())
                """, transfer, payment);
        jdbc.update("""
                insert into payment_anomalies(id,payment_id,booking_id,transfer_id,reason,case_reason,
                    case_status,refund_due_amount,created_at)
                values(?,?,?,?,'OVERPAID','OVERPAID','REFUND_PENDING',15000,now())
                """, anomaly, payment, booking, transfer);
        jdbc.update("""
                insert into payment_refunds(id,anomaly_id,amount,status,requested_by,created_at,updated_at)
                values(?,?,15000,'REQUESTED',?,now(),now())
                """, refund, anomaly, admin);
        String pending = request(owner, UserRole.CUSTOMER, 200);
        for (String value : new String[]{"Đỗ An", "Không phải hóa đơn thuế", "STAY", "20.000 VND", "10.000 VND",
                "Tổng giảm: 30.000 VND", "Áp dụng: 100.000 VND", transfer.toString(), "REQUESTED · 15.000 VND",
                "Đã hoàn: 0 VND", "Tổng đã nhận: 115.000 VND"}) assertTrue(pending.contains(value), value);
        assertFalse(pending.contains("private-"));

        jdbc.update("update payment_refunds set status='TRANSFER_RECORDED',refund_reference=? where id=?",
                "private-reference-" + refund, refund);
        assertTrue(request(owner, UserRole.CUSTOMER, 200).contains("Đã hoàn: 0 VND"));
        jdbc.update("update payment_anomalies set case_status='REFUNDED' where id=?", anomaly);
        jdbc.update("update payment_refunds set status='SUCCEEDED',settled_at=now(),refund_reference=? where id=?",
                "private-reference-" + refund, refund);
        String completed = request(owner, UserRole.CUSTOMER, 200);
        assertTrue(completed.contains("Đã hoàn: 15.000 VND"));
        assertTrue(completed.contains("Thực nhận sau hoàn: 100.000 VND"));
        assertFalse(completed.contains("private-"));
    }
}
