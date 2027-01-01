package io.github.hienpham0344.stayfinder.integration;

import io.github.hienpham0344.stayfinder.booking.service.BookingLifecycleService;
import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.common.exception.IntegrityViolationClassifier;
import io.github.hienpham0344.stayfinder.security.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Real-PostgreSQL race and contract checks for the Wave 1-3 hardening: M4 room-claim exclusion, M1/M2 outbox
 * rewards, H1 immutable transfer ledger, M3 DB-side availability pagination and H2 rate-limit isolation.
 */
@SpringBootTest
@AutoConfigureMockMvc
@EnabledIfSystemProperty(named = "stayfinder.integration", matches = "true")
class PostgresRaceIntegrationTest {
    static final UUID USER = id(2), OTHER = id(3), PARTNER = id(4), ADMIN = id(1), STAY = id(10), TYPE = id(30), ROOM = id(20);

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired JsonMapper json;
    @Autowired JwtService jwt;
    @Autowired PasswordEncoder passwords;
    @Autowired BookingLifecycleService lifecycle;
    @Autowired MutableClock clock;
    @Autowired io.github.hienpham0344.stayfinder.rewards.repository.BookingRewardOutboxRepository outboxRepository;
    @Autowired io.github.hienpham0344.stayfinder.rewards.service.RewardsService rewardsService;

    @TestConfiguration
    static class TimeFixture {
        @Bean @Primary MutableClock raceClock() { return new MutableClock(); }
    }

    static class MutableClock extends Clock {
        private final AtomicReference<Instant> value = new AtomicReference<>(Instant.parse("2027-01-01T00:00:00Z"));
        public ZoneId getZone() { return ZoneOffset.UTC; }
        public Clock withZone(ZoneId zone) { return Clock.fixed(instant(), zone); }
        public Instant instant() { return value.get(); }
        void set(Instant now) { value.set(now); }
    }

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
        clock.set(Instant.parse("2027-01-01T00:00:00Z"));
        Timestamp now = Timestamp.from(clock.instant());
        for (UUID id : List.of(ADMIN, USER, OTHER, PARTNER)) {
            String role = id.equals(ADMIN) ? "admin" : id.equals(PARTNER) ? "partner" : "customer";
            jdbc.update("insert into users(id,full_name,email,password_hash,role,loyalty_points,loyalty_tier,created_at) values(?,?,?,?,?,0,1,?)",
                    id, "Test account", id + "@example.test", passwords.encode("test-password"), role, now);
        }
        jdbc.update("insert into accommodation_type(id,name) values(?,'Hotel')", TYPE);
        jdbc.update("insert into room_type(id,name) values(?,'Standard')", TYPE);
        jdbc.update("insert into accommodations(id,partner_id,type_id,name,address,base_price,status,created_at) values(?,?,?,'Stay','Hà Nội',50000,'active',?)",
                STAY, PARTNER, TYPE, now);
        jdbc.update("insert into room(id,accommodation_id,room_type_id,name,price,status,capacity,created_at) values(?,?,?,'Family',100000,'available',4,?)",
                ROOM, STAY, TYPE, now);
        jdbc.update("insert into images(id,accommodation_id,url) values(?,?,?)", UUID.randomUUID(), STAY, "https://example.test/a.jpg");
    }

    // ---------------------------------------------------------------- M4

    @Test
    void m4_overlappingActiveStayIsRejectedByExclusionConstraintAndMappedTo409() throws Exception {
        UUID booking = book(USER, ROOM, "2027-01-02", "2027-01-04");
        // Bypass the service pre-check: a raw overlapping claim must hit 23P01 on ex_booking_detail_room_stay_claim.
        DataIntegrityViolationException ex = assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "insert into booking_details(id,booking_id,accommodation_snapshot_id,room_snapshot_id,check_in_date,check_out_date,quantity,guests,subtotal) "
                        + "select ?,booking_id,accommodation_snapshot_id,room_snapshot_id,'2027-01-03','2027-01-05',quantity,guests,subtotal "
                        + "from booking_details where booking_id=?", UUID.randomUUID(), booking));
        var details = IntegrityViolationClassifier.details(ex);
        assertEquals("23P01", details.sqlState());
        assertEquals("ex_booking_detail_room_stay_claim", details.constraint());
        assertEquals(io.github.hienpham0344.stayfinder.common.exception.ErrorCode.ROOM_NOT_AVAILABLE,
                IntegrityViolationClassifier.classify(ex).orElseThrow());
        // Back-to-back stay (check-in == previous check-out) is allowed.
        book(OTHER, ROOM, "2027-01-04", "2027-01-06");
        // Cancelled bookings release the claim.
        mvc.perform(auth(post("/api/bookings/" + booking + "/cancel"), USER)).andReturn();
        book(OTHER, ROOM, "2027-01-02", "2027-01-04");

        // Concurrent identical requests: exactly one winner, everyone else a clean ROOM_NOT_AVAILABLE conflict.
        List<MvcResult> raced = concurrent(8, () -> mvc.perform(auth(post("/api/bookings").contentType("application/json")
                .content(bookingBody(ROOM, "2027-03-01", "2027-03-03", 2)), USER)).andReturn());
        assertEquals(1, raced.stream().filter(r -> r.getResponse().getStatus() == 200).count());
        for (MvcResult r : raced) {
            if (r.getResponse().getStatus() == 200) continue;
            assertEquals(409, r.getResponse().getStatus(), r.getResponse().getContentAsString());
            assertEquals("ROOM_NOT_AVAILABLE", json.readTree(r.getResponse().getContentAsString()).path("code").asText());
        }
    }

    // -------------------------------------------------------------- M1/M2

    @Test
    void m1m2_completionWritesOutboxAtomicallyAndConcurrentWorkersCreditBigintPointsExactlyOnce() throws Exception {
        long big = 3_000_000_000L; // beyond int range
        jdbc.update("update users set loyalty_points=? where id=?", big, USER);
        UUID booking = book(USER, ROOM, "2027-01-02", "2027-01-04");
        JsonNode payment = ok(post("/api/bookings/" + booking + "/payments"), USER);
        assertEquals(200, signedWebhook(webhook(payment.path("paymentCode").asText(), 200000, 5001)).getResponse().getStatus());
        assertEquals("confirmed", status(booking));
        clock.set(Instant.parse("2027-01-04T05:00:00Z"));
        jdbc.update("update booking_details set stay_status='OUT' where booking_id=?", booking);
        concurrent(4, () -> lifecycle.complete(booking)); // concurrent completion: still one transition
        assertEquals("completed", status(booking));
        assertEquals(1, jdbc.queryForObject("select count(*) from booking_reward_outbox where booking_id=? and status='PENDING'", Integer.class, booking));
        assertEquals(big, jdbc.queryForObject("select loyalty_points from users where id=?", Long.class, USER), "not credited inside the completion tx");
        concurrent(6, () -> { outboxWorker().tick(); return true; }); // native FOR UPDATE SKIP LOCKED claim
        assertEquals("DONE", jdbc.queryForObject("select status from booking_reward_outbox where booking_id=?", String.class, booking));
        long credited = jdbc.queryForObject("select loyalty_points from users where id=?", Long.class, USER) - big;
        assertTrue(credited > 0, "outbox worker must credit points");
        assertEquals(1, jdbc.queryForObject("select count(*) from reward_ledger where idempotency_key=?", Integer.class, "COMPLETED:" + booking));
        assertEquals(credited, jdbc.queryForObject("select delta from reward_ledger where idempotency_key=?", Long.class, "COMPLETED:" + booking));
        outboxWorker().tick();
        assertEquals(big + credited, jdbc.queryForObject("select loyalty_points from users where id=?", Long.class, USER), "replay must not double-credit");
    }

    // ------------------------------------------------------------------ H1

    @Test
    void h1_exactTransferConfirmsAndUnderpaymentKeepsPaymentPendingWithAnomaly() throws Exception {
        UUID exact = book(USER, ROOM, "2027-01-02", "2027-01-04");
        JsonNode p1 = ok(post("/api/bookings/" + exact + "/payments"), USER);
        assertEquals(200, signedWebhook(webhook(p1.path("paymentCode").asText(), 200000, 6001)).getResponse().getStatus());
        assertEquals("confirmed", status(exact));
        assertEquals("success", jdbc.queryForObject("select status from payments where booking_id=?", String.class, exact));
        assertEquals(0, jdbc.queryForObject("select count(*) from payment_anomalies", Integer.class));

        UUID under = book(OTHER, ROOM, "2027-02-02", "2027-02-04");
        JsonNode p2 = ok(post("/api/bookings/" + under + "/payments"), OTHER);
        assertEquals(200, signedWebhook(webhook(p2.path("paymentCode").asText(), 150000, 6002)).getResponse().getStatus());
        assertEquals("pending", status(under));
        assertEquals("pending", jdbc.queryForObject("select status from payments where booking_id=?", String.class, under));
        assertEquals("UNDERPAID", jdbc.queryForObject("select case_reason from payment_anomalies where booking_id=?", String.class, under));
        assertEquals(2, jdbc.queryForObject("select count(*) from payment_incoming_transfers", Integer.class));
        // The remaining shortfall is NOT credited by a later exact transfer either: each short transfer is refunded individually,
        // the customer can still pay the full amount while the hold is valid.
        assertEquals(200, signedWebhook(webhook(p2.path("paymentCode").asText(), 200000, 6003)).getResponse().getStatus());
        assertEquals("confirmed", status(under));
    }

    @Test
    void h1_overpaymentStaysPendingAndOpensOverpaidCaseWhileLateAfterResaleDoesNotReconfirm() throws Exception {
        UUID over = book(USER, ROOM, "2027-01-02", "2027-01-04");
        JsonNode p1 = ok(post("/api/bookings/" + over + "/payments"), USER);
        assertEquals(200, signedWebhook(webhook(p1.path("paymentCode").asText(), 250000, 7001)).getResponse().getStatus());
        assertEquals("pending", status(over));
        assertEquals("pending", jdbc.queryForObject("select status from payments where booking_id=?", String.class, over));
        assertEquals(200, signedWebhook(webhook(p1.path("paymentCode").asText(), 250000, 7001)).getResponse().getStatus());
        Map<String, Object> overCase = jdbc.queryForMap("select case_reason,refund_due_amount,case_status from payment_anomalies where booking_id=?", over);
        assertEquals("OVERPAID", overCase.get("case_reason"));
        assertEquals(250000L, ((Number) overCase.get("refund_due_amount")).longValue());

        // Only a separate exact transfer can confirm the hold.
        assertEquals(200, signedWebhook(webhook(p1.path("paymentCode").asText(), 200000, 7003)).getResponse().getStatus());
        assertEquals("confirmed", status(over));

        UUID late = book(OTHER, ROOM, "2027-03-02", "2027-03-04");
        JsonNode p2 = ok(post("/api/bookings/" + late + "/payments"), OTHER);
        clock.set(clock.instant().plusSeconds(900)); // hold expired
        book(USER, ROOM, "2027-03-02", "2027-03-04"); // room re-sold
        String payload = webhook(p2.path("paymentCode").asText(), 200000, 7002);
        assertEquals(200, signedWebhook(payload).getResponse().getStatus());
        assertEquals(200, signedWebhook(payload).getResponse().getStatus());
        assertNotEquals("confirmed", status(late));
        assertEquals("pending", jdbc.queryForObject("select status from payments where booking_id=?", String.class, late));
        assertEquals(1, jdbc.queryForObject("select count(*) from payment_incoming_transfers where provider_tx_id='7002'", Integer.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from payment_anomalies where booking_id=?", Integer.class, late));
        assertEquals("LATE_PAYMENT", jdbc.queryForObject("select case_reason from payment_anomalies where booking_id=?", String.class, late));
        assertEquals(1, jdbc.queryForObject("select count(*) from bookings where status='confirmed'", Integer.class));
        // ledger is immutable
        assertThrows(org.springframework.dao.DataAccessException.class, () -> jdbc.update("update payment_incoming_transfers set amount=1"));
        assertThrows(org.springframework.dao.DataAccessException.class, () -> jdbc.update("delete from payment_incoming_transfers"));
    }

    @Test
    void h1_webhookReplayStormProducesOneLedgerRowAndNoDeadlocks() throws Exception {
        UUID booking = book(USER, ROOM, "2027-01-02", "2027-01-04");
        JsonNode payment = ok(post("/api/bookings/" + booking + "/payments"), USER);
        String payload = webhook(payment.path("paymentCode").asText(), 200000, 8001);
        long deadlocksBefore = deadlocks();
        List<MvcResult> replies = concurrent(20, () -> signedWebhook(payload));
        assertTrue(replies.stream().allMatch(r -> r.getResponse().getStatus() == 200),
                replies.stream().map(r -> r.getResponse().getStatus()).toList().toString());
        assertEquals(1, jdbc.queryForObject("select count(*) from payment_incoming_transfers", Integer.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from payments where status='success'", Integer.class));
        assertEquals("confirmed", status(booking));
        assertEquals(0, jdbc.queryForObject("select count(*) from payment_anomalies", Integer.class));
        assertEquals(deadlocksBefore, deadlocks(), "40P01 deadlocks during storm");

        // Storm of a late payload too: still a single ledger row and a single case.
        UUID late = book(OTHER, ROOM, "2027-04-02", "2027-04-04");
        JsonNode p2 = ok(post("/api/bookings/" + late + "/payments"), OTHER);
        clock.set(clock.instant().plusSeconds(900));
        String latePayload = webhook(p2.path("paymentCode").asText(), 200000, 8002);
        List<MvcResult> lateReplies = concurrent(20, () -> signedWebhook(latePayload));
        assertTrue(lateReplies.stream().allMatch(r -> r.getResponse().getStatus() == 200));
        assertEquals(1, jdbc.queryForObject("select count(*) from payment_incoming_transfers where provider_tx_id='8002'", Integer.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from payment_anomalies where booking_id=?", Integer.class, late));
        assertEquals(deadlocksBefore, deadlocks());
    }

    // ------------------------------------------------------------------ M3

    @Test
    void m3_availabilityIsFilteredInSqlBeforePagination() throws Exception {
        List<UUID> rooms = new ArrayList<>(List.of(ROOM));
        for (int i = 1; i < 9; i++) {
            UUID r = UUID.randomUUID();
            jdbc.update("insert into room(id,accommodation_id,room_type_id,name,price,status,capacity,created_at) values(?,?,?,?,?,'available',4,?)",
                    r, STAY, TYPE, "Room " + i, 100000 + i * 1000, Timestamp.from(clock.instant()));
            rooms.add(r);
        }
        // Hold 3 rooms (confirmed/pending-valid) for the searched stay; one back-to-back stay and one expired hold stay available.
        Set<UUID> unavailable = new HashSet<>();
        for (int i = 0; i < 3; i++) { book(USER, rooms.get(i), "2027-05-10", "2027-05-12"); unavailable.add(rooms.get(i)); }
        book(USER, rooms.get(3), "2027-05-08", "2027-05-10"); // ends on check-in day: not an overlap
        book(USER, rooms.get(4), "2027-05-12", "2027-05-14"); // starts on check-out day: not an overlap
        String path = "/api/accommodations/" + STAY + "/rooms";
        Set<String> seen = new LinkedHashSet<>();
        for (int page = 0; page < 3; page++) {
            JsonNode body = ok(get(path).param("checkIn", "2027-05-10").param("checkOut", "2027-05-12")
                    .param("size", "2").param("page", Integer.toString(page)), null);
            assertEquals(6, body.path("totalElements").asInt(), "totalElements counts available rooms only");
            assertEquals(3, body.path("totalPages").asInt());
            assertEquals(page < 2 ? 2 : 2, body.path("content").size());
            for (JsonNode room : body.path("content")) {
                assertTrue(seen.add(room.path("id").asText()), "pages must not overlap");
                assertFalse(unavailable.contains(UUID.fromString(room.path("id").asText())), "unavailable room leaked into a page");
            }
        }
        assertEquals(6, seen.size());
        assertEquals(0, ok(get(path).param("checkIn", "2027-05-10").param("checkOut", "2027-05-12").param("size", "2").param("page", "3"), null)
                .path("content").size());
        // Pending hold that has expired no longer blocks (SQL uses the clock, no scheduler involved).
        clock.set(clock.instant().plusSeconds(1800));
        assertEquals(9, ok(get(path).param("checkIn", "2027-05-10").param("checkOut", "2027-05-12").param("size", "50"), null)
                .path("totalElements").asInt());
    }

    // ------------------------------------------------------------------ H2

    @Test
    void h2_loginLockoutIsScopedToNetworkAndAccount() throws Exception {
        String victim = "{\"email\":\"" + USER + "@example.test\",\"password\":\"wrong-password\"}";
        int attacker429At = 0;
        for (int i = 1; i <= 15 && attacker429At == 0; i++) {
            MvcResult r = mvc.perform(post("/api/auth/login").contentType("application/json").content(victim)
                    .with(req -> { req.setRemoteAddr("198.51.100.10"); return req; })).andReturn();
            if (r.getResponse().getStatus() == 429) {
                attacker429At = i;
                assertNotNull(r.getResponse().getHeader("Retry-After"));
                assertEquals("TOO_MANY_REQUESTS", json.readTree(r.getResponse().getContentAsString()).path("code").asText());
            } else assertEquals(401, r.getResponse().getStatus());
        }
        assertTrue(attacker429At > 1, "attacker network must eventually be throttled");
        // A different network is unaffected, even for the same victim account.
        MvcResult other = mvc.perform(post("/api/auth/login").contentType("application/json").content(victim)
                .with(req -> { req.setRemoteAddr("198.51.100.20"); return req; })).andReturn();
        assertEquals(401, other.getResponse().getStatus());
        // The victim logging in from their own network still succeeds.
        MvcResult legit = mvc.perform(post("/api/auth/login").contentType("application/json")
                .content("{\"email\":\"" + USER + "@example.test\",\"password\":\"test-password\"}")
                .with(req -> { req.setRemoteAddr("198.51.100.30"); return req; })).andReturn();
        assertEquals(200, legit.getResponse().getStatus(), legit.getResponse().getContentAsString());
        // Attacker is still locked on the pair.
        assertEquals(429, mvc.perform(post("/api/auth/login").contentType("application/json").content(victim)
                .with(req -> { req.setRemoteAddr("198.51.100.10"); return req; })).andReturn().getResponse().getStatus());
    }

    // ---------------------------------------------------------------- helpers

    private long deadlocks() {
        return jdbc.queryForObject("select deadlocks from pg_stat_database where datname=current_database()", Long.class);
    }

    private String status(UUID booking) { return jdbc.queryForObject("select status from bookings where id=?", String.class, booking); }

    private UUID book(UUID user, UUID room, String in, String out) throws Exception {
        return UUID.fromString(ok(post("/api/bookings").contentType("application/json").content(bookingBody(room, in, out, 2)), user)
                .path("id").asText());
    }

    private String bookingBody(UUID room, String in, String out, int guests) {
        return "{\"accommodationId\":\"" + STAY + "\",\"roomId\":\"" + room + "\",\"checkIn\":\"" + in
                + "\",\"checkOut\":\"" + out + "\",\"quantity\":1,\"guests\":" + guests + "}";
    }

    private String webhook(String code, long amount, long transaction) {
        return "{\"id\":" + transaction + ",\"code\":\"" + code + "\",\"transferAmount\":" + amount
                + ",\"accountNumber\":\"00000000\",\"transferType\":\"in\"}";
    }

    private MvcResult signedWebhook(String payload) throws Exception {
        String timestamp = Long.toString(clock.instant().getEpochSecond());
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec("test-only-webhook-fixture".getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String signature = "sha256=" + HexFormat.of().formatHex(mac.doFinal((timestamp + "." + payload).getBytes(StandardCharsets.UTF_8)));
        return mvc.perform(post("/api/payments/webhook/sepay").contentType("application/json").content(payload)
                .header("X-SePay-Timestamp", timestamp).header("X-SePay-Signature", signature)).andReturn();
    }

    private JsonNode ok(MockHttpServletRequestBuilder request, UUID user) throws Exception {
        if (user != null) auth(request, user);
        var response = mvc.perform(request).andReturn().getResponse();
        JsonNode body = json.readTree(response.getContentAsString());
        assertEquals(200, response.getStatus(), response.getContentAsString());
        return body.path("result");
    }

    private MockHttpServletRequestBuilder auth(MockHttpServletRequestBuilder request, UUID user) {
        UserRole role = user.equals(ADMIN) ? UserRole.ADMIN : user.equals(PARTNER) ? UserRole.PARTNER : UserRole.CUSTOMER;
        return request.header("Authorization", "Bearer " + jwt.generateToken(user, user + "@example.test", role, 0));
    }

    private static UUID id(int n) { return UUID.fromString(String.format("00000000-0000-0000-0000-%012d", n)); }

    private <T> List<T> concurrent(int size, Callable<T> work) throws Exception {
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            CountDownLatch start = new CountDownLatch(1);
            List<Future<T>> futures = new ArrayList<>();
            for (int i = 0; i < size; i++) futures.add(executor.submit(() -> { start.await(); return work.call(); }));
            start.countDown();
            List<T> results = new ArrayList<>();
            for (var future : futures) results.add(future.get(60, TimeUnit.SECONDS));
            return results;
        }
    }
    /** Scheduling is disabled in tests; drive the (production) outbox worker explicitly. */
    private io.github.hienpham0344.stayfinder.rewards.service.BookingRewardOutboxScheduler outboxWorker() {
        return new io.github.hienpham0344.stayfinder.rewards.service.BookingRewardOutboxScheduler(outboxRepository, rewardsService, clock);
    }
}
