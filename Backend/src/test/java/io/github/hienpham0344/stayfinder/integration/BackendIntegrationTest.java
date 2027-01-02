package io.github.hienpham0344.stayfinder.integration;

import io.github.hienpham0344.stayfinder.booking.service.BookingLifecycleService;
import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.config.CacheConfig;
import io.github.hienpham0344.stayfinder.security.JwtService;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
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
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

@SpringBootTest
@AutoConfigureMockMvc
@EnabledIfSystemProperty(named = "stayfinder.integration", matches = "true")
class BackendIntegrationTest {
    static final UUID ADMIN = id(1), USER = id(2), OTHER = id(3), PARTNER = id(4), OTHER_PARTNER = id(5);
    static final UUID STAY = id(10), OTHER_STAY = id(11), ROOM = id(20), OTHER_ROOM = id(21), TYPE = id(30), FEATURE = id(31);
    static final UUID CATALOG = id(101);
    @org.springframework.test.context.bean.override.mockito.MockitoBean
    io.github.hienpham0344.stayfinder.common.mail.AccountMail mail;
    @Autowired io.github.hienpham0344.stayfinder.security.reset.PasswordResetService resets;
    @Autowired io.github.hienpham0344.stayfinder.security.signup.SignupService signups;
    private final AtomicReference<String> letter = new AtomicReference<>();
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired io.github.hienpham0344.stayfinder.booking.repository.BookingRepository bookingJobs;
    @Autowired JsonMapper json;
    @Autowired JwtService jwt;
    @Autowired PasswordEncoder passwords;
    @Autowired BookingLifecycleService lifecycle;
    @Autowired EntityManagerFactory emf;
    @Autowired MutableClock clock;
    @Autowired io.github.hienpham0344.stayfinder.rewards.repository.BookingRewardOutboxRepository outboxRepository;
    @Autowired io.github.hienpham0344.stayfinder.rewards.service.RewardsService rewardsService;
    @Autowired org.springframework.cache.CacheManager cacheManager;
    @Autowired org.springframework.transaction.PlatformTransactionManager transactions;
    @Autowired org.springframework.context.ApplicationEventPublisher events;
    @Autowired io.github.hienpham0344.stayfinder.accommodation.repository.AccommodationRepository accommodations;
    @Autowired @org.springframework.beans.factory.annotation.Qualifier("requestMappingHandlerMapping")
    org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping routes;
    @Autowired SqlStatementCounter sqlCounter;
    @org.springframework.test.context.bean.override.mockito.MockitoSpyBean
    io.github.hienpham0344.stayfinder.accommodation.repository.ImageRepository images;

    static class SqlStatementCounter {
        private final java.util.concurrent.atomic.AtomicLong count = new java.util.concurrent.atomic.AtomicLong();
        void reset() { count.set(0); }
        long count() { return count.get(); }
        void increment() { count.incrementAndGet(); }
    }

    @TestConfiguration
    static class TimeFixture {
        @Bean @Primary MutableClock testClock() { return new MutableClock(); }
        @Bean SqlStatementCounter sqlStatementCounter() { return new SqlStatementCounter(); }
        @Bean static org.springframework.beans.factory.config.BeanPostProcessor countingDataSourcePostProcessor(SqlStatementCounter counter) {
            return new org.springframework.beans.factory.config.BeanPostProcessor() {
                @Override
                public Object postProcessAfterInitialization(Object bean, String beanName) {
                    if (!(bean instanceof javax.sql.DataSource ds) || java.lang.reflect.Proxy.isProxyClass(bean.getClass())) {
                        return bean;
                    }
                    return java.lang.reflect.Proxy.newProxyInstance(
                            javax.sql.DataSource.class.getClassLoader(),
                            new Class<?>[]{javax.sql.DataSource.class},
                            (proxy, method, args) -> {
                                Object result = method.invoke(ds, args);
                                if ("getConnection".equals(method.getName()) && result instanceof java.sql.Connection conn) {
                                    return java.lang.reflect.Proxy.newProxyInstance(
                                            java.sql.Connection.class.getClassLoader(),
                                            new Class<?>[]{java.sql.Connection.class},
                                            (cProxy, cMethod, cArgs) -> {
                                                String name = cMethod.getName();
                                                if ("prepareStatement".equals(name) || "createStatement".equals(name) || "prepareCall".equals(name)) {
                                                    counter.increment();
                                                }
                                                return cMethod.invoke(conn, cArgs);
                                            });
                                }
                                return result;
                            });
                }
            };
        }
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
        String database = jdbc.queryForObject("select current_database()", String.class);
        if (!"stayfinder_test".equals(database)) throw new IllegalStateException("Refusing fixture outside stayfinder_test");
        org.mockito.Mockito.when(mail.configured()).thenReturn(true);
        org.mockito.Mockito.when(mail.authUrl()).thenReturn("http://localhost:8081/auth/demo");
        org.mockito.Mockito.doAnswer(call -> {
            letter.set(call.getArgument(2, String.class));
            return null;
        }).when(mail).send(org.mockito.Mockito.anyString(), org.mockito.Mockito.anyString(), org.mockito.Mockito.anyString());
        jdbc.execute("truncate pending_signups,payment_incoming_transfers,payment_transfer_observations,payment_transfer_reconciliation,payment_refunds,payment_case_events,payment_reconciliation_state,payment_reconciliation_runs,booking_reward_outbox,payment_anomalies,reward_ledger,reward_vouchers,reward_catalog,audit_logs,partner_applications,"
                + "reviews,favorites,payments,booking_details,bookings,room_snapshot,accommodation_snapshot,"
                + "accommodation_features,images,room,accommodations,room_type,accommodation_type,features,payments_method,users cascade");
        clock.set(Instant.parse("2027-01-01T00:00:00Z"));
        for (UUID id : List.of(ADMIN, USER, OTHER, PARTNER, OTHER_PARTNER)) {
            String role = id.equals(ADMIN) ? "admin" : id.equals(PARTNER) || id.equals(OTHER_PARTNER) ? "partner" : "customer";
            jdbc.update("insert into users(id,full_name,email,password_hash,role,loyalty_points,loyalty_tier,created_at) values(?,?,?,?,?,2000,1,?)",
                    id, "Test account", id + "@example.test", passwords.encode("test-password"), role, java.sql.Timestamp.from(clock.instant()));
            jdbc.update("insert into reward_ledger(id,user_id,delta,balance_after,source_type,source_id,idempotency_key,created_at) values(?,?,2000,2000,'OPENING',?,'opening',?)",
                    UUID.randomUUID(), id, id, java.sql.Timestamp.from(clock.instant()));
        }
        jdbc.update("insert into accommodation_type(id,name) values(?,'Hotel')", TYPE);
        jdbc.update("insert into room_type(id,name) values(?,'Standard')", TYPE);
        jdbc.update("insert into features(id,name) values(?,'Pool')", FEATURE);
        for (UUID id : List.of(STAY, OTHER_STAY)) {
            jdbc.update("insert into accommodations(id,partner_id,type_id,name,address,base_price,status,created_at) values(?,?,?,'Hà Nội Stay','Hà Nội',50000,'active',?)",
                    id, id.equals(STAY) ? PARTNER : OTHER_PARTNER, TYPE, java.sql.Timestamp.from(clock.instant()));
            jdbc.update("insert into room(id,accommodation_id,room_type_id,name,price,status,capacity,created_at) values(?,?,?,'Family',100000,'available',4,?)",
                    id.equals(STAY) ? ROOM : OTHER_ROOM, id, TYPE, java.sql.Timestamp.from(clock.instant()));
            jdbc.update("insert into accommodation_features(accommodation_id,features_id) values(?,?)", id, FEATURE);
            jdbc.update("insert into images(id,accommodation_id,url) values(?,?,?)", UUID.randomUUID(), id, "https://example.test/approved.jpg");
        }
        // A cheap room cannot satisfy a four-guest search; matched rate must remain 100000.
        jdbc.update("insert into room(id,accommodation_id,room_type_id,name,price,status,capacity,created_at) values(?,?,?,'Single',50000,'available',1,?)",
                id(22), STAY, TYPE, java.sql.Timestamp.from(clock.instant()));
        jdbc.update("insert into reward_catalog(id,name,points_cost,discount_amount,min_spend,validity_days,enabled,created_at) values(?,'Discount',1000,10000,100000,30,true,?)",
                CATALOG, java.sql.Timestamp.from(clock.instant()));
    }

    @Test
    void publicSearchFiltersMatchingRoomsAndHidesInactiveProperties() throws Exception {
        JsonNode page = result(get("/api/accommodations").param("guests", "4").param("maxPrice", "90000"), null, 200);
        assertEquals(0, page.path("content").size());
        jdbc.update("delete from images where accommodation_id=?", OTHER_STAY);
        page = result(get("/api/accommodations").param("guests", "4").param("featureIds", FEATURE.toString()), null, 200);
        assertEquals(2, page.path("content").size());
        assertEquals(100000, page.path("content").get(0).path("matchedPrice").asInt());
        for (JsonNode stay : page.path("content")) {
            if (STAY.toString().equals(stay.path("id").asText())) {
                assertEquals("https://example.test/approved.jpg", stay.path("thumbnailUrl").asText());
            } else {
                assertFalse(stay.hasNonNull("thumbnailUrl"));
            }
        }
        jdbc.update("update accommodations set status='inactive' where id=?", STAY);
        result(get("/api/accommodations/" + STAY), null, 404);
        result(get("/api/accommodations/" + STAY + "/reviews/page"), null, 404);
        result(get("/api/accommodations").param("checkIn", "2027-01-02"), null, 400);
    }

    @Test
    void wishlistShowsOnlyTheSignedInUsersSavedStaysAndCoverImages() throws Exception {
        result(put("/api/favorites/" + STAY), USER, 200);
        result(put("/api/favorites/" + OTHER_STAY), OTHER, 200);
        JsonNode saved = result(get("/api/favorites/accommodations").param("size", "1"), USER, 200);
        assertEquals(1, saved.path("totalElements").asInt());
        assertEquals(STAY.toString(), saved.path("content").get(0).path("id").asText());
        assertEquals("https://example.test/approved.jpg", saved.path("content").get(0).path("thumbnailUrl").asText());
        result(delete("/api/favorites/" + STAY), USER, 200);
        assertEquals(0, result(get("/api/favorites/accommodations"), USER, 200).path("totalElements").asInt());
    }

    @Test
    void catalogPaginationIsStableAndNameAddressTypeFiltersIntersect() throws Exception {
        // Equal names/timestamps must still produce deterministic, disjoint pages.
        for (int page = 0; page < 2; page++) {
            UUID expected = page == 0 ? OTHER_STAY : STAY;
            JsonNode first = result(get("/api/accommodations").param("page", Integer.toString(page))
                    .param("size", "1").param("sort", "name").param("direction", "asc"), null, 200);
            assertEquals(2, first.path("totalElements").asInt());
            assertEquals(1, first.path("content").size());
            assertEquals(expected.toString(), first.path("content").get(0).path("id").asText());
            assertEquals(first, result(get("/api/accommodations").param("page", Integer.toString(page))
                    .param("size", "1").param("sort", "name").param("direction", "asc"), null, 200));
        }
        JsonNode outside = result(get("/api/accommodations").param("page", "2").param("size", "1"), null, 200);
        assertEquals(0, outside.path("content").size());
        assertEquals(2, outside.path("totalElements").asInt());
        assertEquals(OTHER_STAY.toString(), result(get("/api/accommodations").param("sort", "passwordHash")
                .param("size", "1"), null, 200).path("content").get(0).path("id").asText());

        UUID villa = id(32);
        jdbc.update("insert into accommodation_type(id,name) values(?,'Villa')", villa);
        jdbc.update("update accommodations set name='Lotus Resort',address='Đà Nẵng' where id=?", STAY);
        jdbc.update("update accommodations set name='Mountain Lodge',address='Huế',type_id=? where id=?", villa, OTHER_STAY);
        JsonNode byName = result(get("/api/accommodations").param("q", "Lotus").param("typeId", TYPE.toString()), null, 200);
        assertEquals(1, byName.path("content").size());
        assertEquals(STAY.toString(), byName.path("content").get(0).path("id").asText());
        JsonNode byAddress = result(get("/api/accommodations").param("q", "Huế").param("typeId", villa.toString()), null, 200);
        assertEquals(1, byAddress.path("content").size());
        assertEquals(OTHER_STAY.toString(), byAddress.path("content").get(0).path("id").asText());
        JsonNode mismatch = result(get("/api/accommodations").param("q", "Đà Nẵng").param("typeId", villa.toString()), null, 200);
        assertEquals(0, mismatch.path("totalElements").asInt());
        assertEquals(0, mismatch.path("content").size());
        assertEquals(0, result(get("/api/accommodations").param("q", "%"), null, 200).path("totalElements").asInt());
    }

    @Test
    void ownershipCapacityAndConcurrentBookingAreEnforcedByPostgres() throws Exception {
        result(post("/api/bookings").contentType("application/json").content(bookingBody(ROOM, 5, null)), USER, 409);
        List<MvcResult> raced = concurrent(2, () -> mvc.perform(post("/api/bookings").header("Authorization", bearer(USER))
                .contentType("application/json").content(bookingBody(ROOM, 4, null))).andReturn());
        assertEquals(1, raced.stream().filter(r -> r.getResponse().getStatus() == 200).count());
        assertTrue(raced.stream().allMatch(r -> List.of(200, 409).contains(r.getResponse().getStatus())));
        UUID booking = jdbc.queryForObject("select id from bookings", UUID.class);
        result(get("/api/bookings/" + booking), OTHER, 404);
        result(post("/api/bookings/" + booking + "/cancel"), OTHER, 404);
        result(get("/api/bookings/" + booking + "/payments"), OTHER, 404);
        result(get("/api/partner/bookings/" + booking), OTHER_PARTNER, 404);
        result(get("/api/partner/bookings/" + booking), PARTNER, 200);
    }

    @Test
    void concurrentRedemptionsAndRetriesCannotOverspendPoints() throws Exception {
        String key = UUID.randomUUID().toString();
        String body = "{\"catalogId\":\"" + CATALOG + "\",\"idempotencyKey\":\"" + key + "\"}";
        List<MvcResult> raced = concurrent(6, () -> mvc.perform(post("/api/rewards/redeem").header("Authorization", bearer(USER))
                .contentType("application/json").content(body)).andReturn());
        assertTrue(raced.stream().allMatch(r -> r.getResponse().getStatus() == 200));
        assertEquals(1, jdbc.queryForObject("select count(*) from reward_vouchers where user_id=?", Integer.class, USER));
        assertEquals(1000, jdbc.queryForObject("select loyalty_points from users where id=?", Integer.class, USER));
        var competing = concurrent(4, () -> mvc.perform(post("/api/rewards/redeem").header("Authorization", bearer(USER))
                .contentType("application/json").content("{\"catalogId\":\"" + CATALOG + "\",\"idempotencyKey\":\"" + UUID.randomUUID() + "\"}")).andReturn());
        assertEquals(1, competing.stream().filter(r -> r.getResponse().getStatus() == 200).count());
        assertTrue(competing.stream().allMatch(r -> List.of(200, 400).contains(r.getResponse().getStatus())));
        assertEquals(0, jdbc.queryForObject("select loyalty_points from users where id=?", Integer.class, USER));
        assertEquals(2, jdbc.queryForObject("select count(*) from reward_vouchers where user_id=?", Integer.class, USER));
    }

    @Test
    void discountedPaymentReplayCompletionAndReviewFormAConsistentFlow() throws Exception {
        UUID voucher = redeem();
        JsonNode created = result(post("/api/bookings").contentType("application/json").content(bookingBody(ROOM, 4, voucher)), USER, 200);
        UUID booking = UUID.fromString(created.path("id").asText());
        assertEquals(190000, created.path("totalPrice").asInt());
        JsonNode payment = result(post("/api/bookings/" + booking + "/payments"), USER, 200);
        String payload = webhook(payment.path("paymentCode").asText(), 190000, 1001);
        var replies = concurrent(6, () -> signedWebhook(payload));
        assertTrue(replies.stream().allMatch(r -> r.getResponse().getStatus() == 200));
        assertEquals("confirmed", jdbc.queryForObject("select status from bookings where id=?", String.class, booking));
        assertEquals("USED", jdbc.queryForObject("select status from reward_vouchers where id=?", String.class, voucher));
        // Once check-in date arrives (today >= checkIn), cancelling a CONFIRMED booking is rejected 409.
        clock.set(Instant.parse("2027-01-02T05:00:00Z"));
        result(post("/api/bookings/" + booking + "/cancel"), USER, 409);
        clock.set(Instant.parse("2027-01-02T07:00:00Z"));
        recordVisit(booking,PARTNER,"IN");
        clock.set(Instant.parse("2027-01-04T05:00:00Z"));
        recordVisit(booking,PARTNER,"OUT");
        concurrent(3, () -> { lifecycle.complete(booking); return true; });
        assertEquals("completed", jdbc.queryForObject("select status from bookings where id=?", String.class, booking));
        assertEquals(1000, jdbc.queryForObject("select loyalty_points from users where id=?", Integer.class, USER), "points are credited only by the outbox worker");
        outboxWorker().tick();
        outboxWorker().tick(); // idempotent
        assertEquals(1190L, jdbc.queryForObject("select loyalty_points from users where id=?", Long.class, USER));
        assertEquals(1, jdbc.queryForObject("select count(*) from reward_ledger where idempotency_key=?", Integer.class, "COMPLETED:" + booking));
        String review = "{\"bookingId\":\"" + booking + "\",\"rating\":5,\"comment\":\"Good stay\"}";
        JsonNode posted = result(post("/api/accommodations/" + STAY + "/reviews").contentType("application/json").content(review), USER, 200);
        result(post("/api/accommodations/" + STAY + "/reviews").contentType("application/json").content(review), USER, 409);
        result(post("/api/admin/reviews/" + posted.path("id").asText() + "/moderation").contentType("application/json")
                .content("{\"hidden\":true,\"reason\":\"test\",\"version\":0}"), ADMIN, 200);
        assertEquals(0, result(get("/api/accommodations/" + STAY + "/reviews/page"), null, 200).path("content").size());
        assertEquals(190000, result(get("/api/admin/statistics"), ADMIN, 200).path("receivedRevenue").asInt());
    }

    @Test
    void expiryReleasesRoomWithoutSchedulerAndLateWebhookIsRecordedOnce() throws Exception {
        UUID voucher = redeem();
        UUID booking = UUID.fromString(result(post("/api/bookings").contentType("application/json").content(bookingBody(ROOM, 2, voucher)), USER, 200).path("id").asText());
        JsonNode payment = result(post("/api/bookings/" + booking + "/payments"), USER, 200);
        clock.set(clock.instant().plusSeconds(900));
        result(post("/api/bookings").contentType("application/json").content(bookingBody(ROOM, 2, null)), OTHER, 200);
        String payload = webhook(payment.path("paymentCode").asText(), 190000, 1002);
        assertEquals(200, signedWebhook(payload).getResponse().getStatus());
        assertEquals(200, signedWebhook(payload).getResponse().getStatus());
        assertEquals(1, jdbc.queryForObject("select count(*) from payment_anomalies", Integer.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from payment_incoming_transfers", Integer.class));
        lifecycle.expire(booking);
        assertEquals("EXPIRED", jdbc.queryForObject("select cancellation_reason from bookings where id=?", String.class, booking));
        assertEquals("AVAILABLE", jdbc.queryForObject("select status from reward_vouchers where id=?", String.class, voucher));
    }

    @Test
    void webhookRacingExpiryCannotConfirmAnExpiredHoldOrConsumeItsVoucher() throws Exception {
        createPromotion("RACE20", 20, 0, 1);
        UUID voucher = redeem();
        UUID booking = UUID.fromString(result(post("/api/bookings").contentType("application/json")
                .content(promotedBookingBody(ROOM, 2, voucher, "RACE20")), USER, 200).path("id").asText());
        JsonNode payment = result(post("/api/bookings/" + booking + "/payments"), USER, 200);
        // Freeze exactly at expiry before starting either worker; no process-wide clock changes in flight.
        clock.set(clock.instant().plusSeconds(900));
        String payload = webhook(payment.path("paymentCode").asText(), 150000, 1011);
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            Future<?> blocker = executor.submit(() -> new org.springframework.transaction.support.TransactionTemplate(transactions)
                    .executeWithoutResult(status -> {
                        jdbc.queryForObject("select id from bookings where id=? for update", UUID.class, booking);
                        locked.countDown();
                        try { assertTrue(release.await(15, TimeUnit.SECONDS)); }
                        catch (InterruptedException ex) { Thread.currentThread().interrupt(); throw new IllegalStateException(ex); }
                    }));
            try {
                assertTrue(locked.await(10, TimeUnit.SECONDS));
                Future<?> expiry = executor.submit(() -> lifecycle.expire(booking));
                Future<MvcResult> callback = executor.submit(() -> signedWebhook(payload));
                try {
                    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
                    int waiting = 0;
                    while (System.nanoTime() < deadline) {
                        waiting = jdbc.queryForObject("select count(*) from pg_stat_activity where datname=current_database() "
                                + "and pid<>pg_backend_pid() and wait_event_type='Lock'", Integer.class);
                        if (waiting >= 2) break;
                        Thread.sleep(20);
                    }
                    assertTrue(waiting >= 2, "Both expiry and webhook must contend for the held booking lock");
                    assertFalse(expiry.isDone());
                    assertFalse(callback.isDone());
                } finally { release.countDown(); }
                blocker.get(20, TimeUnit.SECONDS);
                expiry.get(20, TimeUnit.SECONDS);
                assertEquals(200, callback.get(20, TimeUnit.SECONDS).getResponse().getStatus());
            } finally { release.countDown(); }
        }
        assertEquals("cancelled", jdbc.queryForObject("select status from bookings where id=?", String.class, booking));
        assertEquals("EXPIRED", jdbc.queryForObject("select cancellation_reason from bookings where id=?", String.class, booking));
        assertEquals("failed", jdbc.queryForObject("select status from payments where booking_id=?", String.class, booking));
        assertNull(jdbc.queryForObject("select transaction_id from payments where booking_id=?", String.class, booking));
        assertEquals("AVAILABLE", jdbc.queryForObject("select status from reward_vouchers where id=?", String.class, voucher));
        assertEquals("RELEASED", jdbc.queryForObject("select status from promotion_usage where booking_id=?", String.class, booking));
        assertEquals(200, signedWebhook(payload).getResponse().getStatus());
        assertEquals(1, jdbc.queryForObject("select count(*) from payment_anomalies where booking_id=?", Integer.class, booking));
        assertEquals(1, jdbc.queryForObject("select count(*) from payment_incoming_transfers", Integer.class));
        assertEquals(1000, jdbc.queryForObject("select loyalty_points from users where id=?", Integer.class, USER));
    }

    @Test
    void signedUnknownTransfersDoNotExhaustTheConnectionPool() throws Exception {
        var replies = concurrent(20, () -> signedWebhook(webhook("invalid", 1000, 9001)));
        assertTrue(replies.stream().allMatch(r -> r.getResponse().getStatus() == 200), "signed unknown transfers are ledgered, never retried by the provider");
        assertEquals(1, jdbc.queryForObject("select count(*) from payment_anomalies", Integer.class));
        result(get("/api/admin/payment-anomalies"), ADMIN, 200);
    }

    @Test
    void reusedProviderTransactionAcrossTwoBookingsCannotConfirmBoth() throws Exception {
        UUID first = UUID.fromString(result(post("/api/bookings").contentType("application/json").content(bookingBody(ROOM, 2, null)), USER, 200).path("id").asText());
        String secondBody = bookingBody(OTHER_ROOM, 2, null).replace(STAY.toString(), OTHER_STAY.toString());
        UUID second = UUID.fromString(result(post("/api/bookings").contentType("application/json").content(secondBody), OTHER, 200).path("id").asText());
        var a = result(post("/api/bookings/" + first + "/payments"), USER, 200);
        var b = result(post("/api/bookings/" + second + "/payments"), OTHER, 200);
        java.util.concurrent.atomic.AtomicInteger index = new java.util.concurrent.atomic.AtomicInteger();
        var responses = concurrent(2, () -> signedWebhook(webhook((index.getAndIncrement() == 0 ? a : b).path("paymentCode").asText(), 200000, 1003)));
        assertTrue(responses.stream().allMatch(r -> r.getResponse().getStatus() == 200));
        // The conflicting replay (same provider id, different payment code) is retained as an immutable observation flagged
        // identity_conflict against the single ledger row; the transfer is applied to exactly one booking.
        assertEquals(1, jdbc.queryForObject("select count(*) from payment_incoming_transfers", Integer.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from payment_transfer_observations where identity_conflict", Integer.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from payments where status='success'", Integer.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from bookings where status='confirmed'", Integer.class));
    }

    @Test
    void bookingWaitingOnPartnerEditCannotUseUnapprovedRoom() throws Exception {
        CountDownLatch edited = new CountDownLatch(1);
        CountDownLatch commitEdit = new CountDownLatch(1);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            Future<?> edit = executor.submit(() -> new org.springframework.transaction.support.TransactionTemplate(transactions)
                    .executeWithoutResult(status -> {
                        jdbc.queryForObject("select id from accommodations where id=? for update", UUID.class, STAY);
                        jdbc.queryForObject("select id from room where id=? for update", UUID.class, ROOM);
                        jdbc.update("update room set price=150000,version=version+1 where id=?", ROOM);
                        jdbc.update("update accommodations set status='pending',version=version+1 where id=?", STAY);
                        edited.countDown();
                        try { assertTrue(commitEdit.await(10, TimeUnit.SECONDS)); }
                        catch (InterruptedException ex) { Thread.currentThread().interrupt(); throw new IllegalStateException(ex); }
                    }));
            assertTrue(edited.await(10, TimeUnit.SECONDS));
            Future<MvcResult> booking = executor.submit(() -> mvc.perform(post("/api/bookings")
                    .header("Authorization", bearer(USER)).contentType("application/json")
                    .content(bookingBody(ROOM, 2, null))).andReturn());
            try {
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
                boolean waiting = false;
                while (System.nanoTime() < deadline) {
                    waiting = Boolean.TRUE.equals(jdbc.queryForObject("select exists(select 1 from pg_stat_activity "
                            + "where datname=current_database() and pid<>pg_backend_pid() and wait_event_type='Lock')", Boolean.class));
                    if (waiting) break;
                    Thread.sleep(20);
                }
                assertTrue(waiting, "Booking must wait for the in-flight edit");
            } finally { commitEdit.countDown(); }
            edit.get(15, TimeUnit.SECONDS);
            assertEquals(404, booking.get(15, TimeUnit.SECONDS).getResponse().getStatus());
            assertEquals(0, jdbc.queryForObject("select count(*) from bookings", Integer.class));
        }
    }

    @Test
    void concurrentBookingsCannotReserveTheSameVoucherTwice() throws Exception {
        UUID voucher = redeem();
        java.util.concurrent.atomic.AtomicInteger index = new java.util.concurrent.atomic.AtomicInteger();
        var responses = concurrent(2, () -> {
            boolean first = index.getAndIncrement() == 0;
            String body = bookingBody(first ? ROOM : OTHER_ROOM, 2, voucher);
            if (!first) body = body.replace(STAY.toString(), OTHER_STAY.toString());
            return mvc.perform(post("/api/bookings").header("Authorization", bearer(USER)).contentType("application/json").content(body)).andReturn();
        });
        assertEquals(1, responses.stream().filter(r -> r.getResponse().getStatus() == 200).count());
        assertTrue(responses.stream().allMatch(r -> List.of(200, 400, 409).contains(r.getResponse().getStatus())));
        assertEquals(1, jdbc.queryForObject("select count(*) from bookings", Integer.class));
        assertEquals("RESERVED", jdbc.queryForObject("select status from reward_vouchers where id=?", String.class, voucher));
    }

    @Test
    void webhookRacingCancellationCannotLeavePaymentAndBookingInConflictingStates() throws Exception {
        createPromotion("RACE20", 20, 0, 1);
        UUID voucher = redeem();
        UUID booking = UUID.fromString(result(post("/api/bookings").contentType("application/json").content(promotedBookingBody(ROOM, 2, voucher, "RACE20")), USER, 200).path("id").asText());
        var payment = result(post("/api/bookings/" + booking + "/payments"), USER, 200);
        java.util.concurrent.atomic.AtomicInteger index = new java.util.concurrent.atomic.AtomicInteger();
        var responses = concurrent(2, () -> index.getAndIncrement() == 0
                ? mvc.perform(post("/api/bookings/" + booking + "/cancel").header("Authorization", bearer(USER))).andReturn()
                : signedWebhook(webhook(payment.path("paymentCode").asText(), 150000, 1004)));
        assertTrue(responses.stream().allMatch(r -> List.of(200, 409).contains(r.getResponse().getStatus())));
        String state = jdbc.queryForObject("select status from bookings where id=?", String.class, booking);
        assertTrue(List.of("confirmed", "cancelled").contains(state));
        assertEquals(state.equals("confirmed") ? "success" : "failed", jdbc.queryForObject("select status from payments where booking_id=?", String.class, booking));
        assertEquals(state.equals("confirmed") ? "USED" : "AVAILABLE", jdbc.queryForObject("select status from reward_vouchers where id=?", String.class, voucher));
        assertEquals(state.equals("confirmed") ? "USED" : "RELEASED", jdbc.queryForObject("select status from promotion_usage where booking_id=?", String.class, booking));
    }

    @Test
    void concurrentAdminChangesCannotDisableEveryAdministrator() throws Exception {
        jdbc.update("update users set role='admin' where id=?", OTHER);
        java.util.concurrent.atomic.AtomicInteger index = new java.util.concurrent.atomic.AtomicInteger();
        var responses = concurrent(2, () -> {
            boolean first = index.getAndIncrement() == 0;
            UUID actor = first ? ADMIN : OTHER, target = first ? OTHER : ADMIN;
            return mvc.perform(patch("/api/admin/users/" + target).header("Authorization", bearer(actor)).contentType("application/json")
                    .content("{\"role\":\"ADMIN\",\"enabled\":false,\"reason\":\"concurrent test\",\"version\":0}")).andReturn();
        });
        assertEquals(1, responses.stream().filter(r -> r.getResponse().getStatus() == 200).count());
        assertTrue(responses.stream().allMatch(r -> List.of(200, 401, 403).contains(r.getResponse().getStatus())));
        assertEquals(1, jdbc.queryForObject("select count(*) from users where role='admin' and enabled", Integer.class));
    }

    @Test
    void cacheCannotExposeUnpublishedStayAndRollbackDoesNotInvalidateCommittedData() throws Exception {
        result(get("/api/accommodations/" + STAY), null, 200);
        result(get("/api/accommodations/" + STAY), null, 200);
        result(post("/api/admin/accommodations/" + STAY + "/moderation").contentType("application/json")
                .content("{\"status\":\"INACTIVE\",\"reason\":\"test hide\",\"version\":0}"), ADMIN, 200);
        result(get("/api/accommodations/" + STAY), null, 404);
        result(post("/api/admin/accommodations/" + STAY + "/moderation").contentType("application/json")
                .content("{\"status\":\"ACTIVE\",\"reason\":\"test publish\",\"version\":1}"), ADMIN, 200);
        result(get("/api/accommodations/" + STAY), null, 200);
        long before = jdbc.queryForObject("select version from accommodations where id=?", Long.class, STAY);
        result(post("/api/admin/accommodations/" + STAY + "/moderation").contentType("application/json")
                .content("{\"status\":\"INACTIVE\",\"reason\":\"stale\",\"version\":0}"), ADMIN, 409);
        assertEquals(before, jdbc.queryForObject("select version from accommodations where id=?", Long.class, STAY));
        result(get("/api/accommodations/" + STAY), null, 200);
    }

    @Test
    void cacheHitAvoidsMetadataQueriesAndRolledBackChangeKeepsCommittedVersion() throws Exception {
        cacheManager.getCache("accommodation-detail").clear();
        var stats = emf.unwrap(SessionFactory.class).getStatistics();
        stats.clear();
        result(get("/api/accommodations/" + STAY), null, 200);
        assertEquals(4, stats.getPrepareStatementCount());
        stats.clear();
        result(get("/api/accommodations/" + STAY), null, 200);
        assertEquals(1, stats.getPrepareStatementCount());
        assertThrows(IllegalStateException.class, () -> new org.springframework.transaction.support.TransactionTemplate(transactions).execute(status -> {
            var item = accommodations.findById(STAY).orElseThrow();
            item.setName("Uncommitted title"); accommodations.saveAndFlush(item);
            events.publishEvent(new io.github.hienpham0344.stayfinder.accommodation.service.AccommodationChanged(STAY));
            throw new IllegalStateException("Rollback fixture");
        }));
        stats.clear();
        assertEquals("Hà Nội Stay", result(get("/api/accommodations/" + STAY), null, 200).path("accommodation").path("name").asText());
        assertEquals(1, stats.getPrepareStatementCount());
    }

    @Test
    void cacheMissCannotMixApprovedPropertyWithConcurrentlyUnapprovedImages() throws Exception {
        cacheManager.getCache("accommodation-detail").clear();
        CountDownLatch readStarted = new CountDownLatch(1);
        CountDownLatch resumeRead = new CountDownLatch(1);
        var repositoryDelegate = org.mockito.Mockito.mockingDetails(images).getMockCreationSettings().getDefaultAnswer();
        org.mockito.Mockito.doAnswer(invocation -> {
            readStarted.countDown();
            assertTrue(resumeRead.await(10, TimeUnit.SECONDS));
            return repositoryDelegate.answer(invocation);
        }).when(images).findByAccommodationId(STAY);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            Future<JsonNode> response = executor.submit(() -> result(get("/api/accommodations/" + STAY), null, 200));
            try {
                assertTrue(readStarted.await(10, TimeUnit.SECONDS));
                String body = "{\"name\":\"Pending Stay\",\"address\":\"Hà Nội\",\"typeId\":\"" + TYPE
                        + "\",\"basePrice\":100000,\"imageUrls\":[\"https://example.test/unapproved.jpg\"],\"featureIds\":[\"" + FEATURE + "\"],\"version\":0}";
                result(put("/api/partner/accommodations/" + STAY).contentType("application/json").content(body), PARTNER, 200);
            } finally { resumeRead.countDown(); }
            assertEquals("https://example.test/approved.jpg", response.get(15, TimeUnit.SECONDS).path("images").get(0).path("url").asText());
            result(get("/api/accommodations/" + STAY), null, 404);
        }
    }

    @Test
    void partnerEditingMetadataRequiresApprovalAndCannotChangeAnotherPartnersProperty() throws Exception {
        String body = "{\"name\":\"Changed Stay\",\"address\":\"Hà Nội\",\"description\":\"Updated\",\"typeId\":\"" + TYPE
                + "\",\"basePrice\":100000,\"imageUrls\":[\"https://example.test/photo.jpg\"],\"featureIds\":[\"" + FEATURE + "\"],\"version\":0}";
        result(put("/api/partner/accommodations/" + STAY).contentType("application/json").content(body), OTHER_PARTNER, 404);
        result(get("/api/accommodations/" + STAY), null, 200);
        JsonNode updated = result(put("/api/partner/accommodations/" + STAY).contentType("application/json").content(body), PARTNER, 200);
        assertEquals("PENDING", updated.path("accommodation").path("status").asText());
        result(get("/api/accommodations/" + STAY), null, 404);
        result(put("/api/partner/accommodations/" + STAY).contentType("application/json").content(body), PARTNER, 409);
        result(post("/api/admin/accommodations/" + STAY + "/moderation").contentType("application/json")
                .content("{\"status\":\"ACTIVE\",\"reason\":\"approved\",\"version\":1}"), ADMIN, 200);
        assertEquals("Changed Stay", result(get("/api/accommodations/" + STAY), null, 200).path("accommodation").path("name").asText());
    }

    @Test
    void approvedRoomPriceChangesPreserveExistingBookingSnapshotsAndPaymentAmount() throws Exception {
        UUID booking = UUID.fromString(result(post("/api/bookings").contentType("application/json")
                .content(bookingBody(ROOM, 2, null)), USER, 200).path("id").asText());
        JsonNode before = result(get("/api/bookings/" + booking), USER, 200);
        assertEquals(200000, before.path("totalPrice").asInt());
        UUID snapshot = UUID.fromString(before.path("details").get(0).path("roomSnapshotId").asText());
        String edit = "{\"roomTypeId\":\"" + TYPE + "\",\"name\":\"Family repriced\",\"description\":\"Updated\","
                + "\"price\":150000,\"capacity\":4,\"status\":\"AVAILABLE\",\"version\":0}";
        result(put("/api/partner/accommodations/" + STAY + "/rooms/" + ROOM).contentType("application/json")
                .content(edit), PARTNER, 200);
        result(get("/api/accommodations/" + STAY), null, 404);
        result(post("/api/admin/accommodations/" + STAY + "/moderation").contentType("application/json")
                .content("{\"status\":\"ACTIVE\",\"reason\":\"approved revised rate\",\"version\":1}"), ADMIN, 200);

        assertEquals(before, result(get("/api/bookings/" + booking), USER, 200));
        assertEquals(100000, jdbc.queryForObject("select price from room_snapshot where id=?", java.math.BigDecimal.class, snapshot).intValueExact());
        JsonNode payment = result(post("/api/bookings/" + booking + "/payments"), USER, 200);
        assertEquals(200000, payment.path("amount").asInt());
        assertEquals(200, signedWebhook(webhook(payment.path("paymentCode").asText(), 200000, 1012)).getResponse().getStatus());
        assertEquals("CONFIRMED", result(get("/api/bookings/" + booking), USER, 200).path("status").asText());

        String later = bookingBody(ROOM, 2, null).replace("2027-01-02", "2027-02-02").replace("2027-01-04", "2027-02-04");
        JsonNode fresh = result(post("/api/bookings").contentType("application/json").content(later), USER, 200);
        assertEquals(300000, fresh.path("totalPrice").asInt());
        assertEquals("Family repriced", fresh.path("details").get(0).path("roomName").asText());
    }

    @Test
    void partnerApplicationApprovalIsIdempotentAndInvalidatesOldToken() throws Exception {
        // Existing customers may still have pending records from before migration 012.
        UUID legacy = UUID.randomUUID();
        jdbc.update("insert into partner_applications(id,user_id,business_name,status,created_at) values(?,?,?,'PENDING',now())",
                legacy, USER, "Test partner");
        String path = "/api/admin/partner-applications/" + legacy + "/decision";
        String body = "{\"approved\":true,\"reason\":\"verified\",\"version\":0}";
        var replies = concurrent(3, () -> mvc.perform(post(path).header("Authorization", bearer(ADMIN))
                .contentType("application/json").content(body)).andReturn());
        assertTrue(replies.stream().allMatch(r -> r.getResponse().getStatus() == 200));
        result(get("/api/users/me"), USER, 401);
        assertEquals(1L, jdbc.queryForObject("select auth_version from users where id=?", Long.class, USER));
        assertEquals("partner", jdbc.queryForObject("select role from users where id=?", String.class, USER));
        result(get("/api/partner/accommodations"), OTHER, 403);
        result(get("/api/admin/users"), PARTNER, 403);
    }

    @Test
    void lastAdminProtectionAndSessionRevocationWorkThroughHttp() throws Exception {
        result(patch("/api/admin/users/" + ADMIN).contentType("application/json")
                .content("{\"role\":\"CUSTOMER\",\"enabled\":true,\"reason\":\"test\",\"version\":0}"), ADMIN, 403);
        result(patch("/api/admin/users/" + USER).contentType("application/json")
                .content("{\"role\":\"CUSTOMER\",\"enabled\":false,\"reason\":\"test\",\"version\":0}"), ADMIN, 200);
        result(get("/api/users/me"), USER, 401);
        result(post("/api/auth/logout"), OTHER, 200);
        result(get("/api/users/me"), OTHER, 401);
    }

    @Test
    void adminCatalogChangesAreVersionedAndAudited() throws Exception {
        String body = "{\"name\":\"New voucher\",\"pointsCost\":1000,\"discountAmount\":10000,\"minSpend\":100000,\"validityDays\":30,\"enabled\":true,\"version\":0}";
        result(post("/api/admin/reward-catalog").contentType("application/json").content(body), PARTNER, 403);
        JsonNode catalog = result(post("/api/admin/reward-catalog").contentType("application/json").content(body), ADMIN, 200);
        String path = "/api/admin/reward-catalog/" + catalog.path("id").asText();
        result(put(path).contentType("application/json").content(body.replace("true", "false")), ADMIN, 200);
        result(put(path).contentType("application/json").content(body), ADMIN, 409);
        result(post("/api/rewards/redeem").contentType("application/json").content("{\"catalogId\":\"" + catalog.path("id").asText()
                + "\",\"idempotencyKey\":\"" + UUID.randomUUID() + "\"}"), USER, 400);
        assertEquals(2, jdbc.queryForObject("select count(*) from audit_logs where target_type='reward_catalog'", Integer.class));
    }

    @Test
    void localCredentialsAndPasswordRevocationWorkAgainstPersistedAccount() throws Exception {
        String email = "new@example.test";
        accountPost("register", Map.of("email", email, "password", "test-password", "fullName", "New Customer"), 200);
        assertEquals(0, jdbc.queryForObject("select count(*) from users where email=?", Integer.class, email));
        String token = delivered(true);
        accountPost("verify-email", Map.of("token", token, "password", "test-password"), 200);
        accountPost("verify-email", Map.of("token", token, "password", "test-password"), 400);
        JsonNode account = accountPost("login", Map.of("email", email, "password", "test-password"), 200);
        UUID userId = UUID.fromString(account.path("user").path("id").asText());
        assertEquals("CUSTOMER", account.path("user").path("role").asText());
        result(patch("/api/users/me").contentType("application/json").content("{\"fullName\":\"Updated Customer\",\"phone\":\"0900000000\"}"), userId, 200);
        result(put("/api/users/me/password").contentType("application/json")
                .content("{\"currentPassword\":\"test-password\",\"newPassword\":\"replacement-password\"}"), userId, 200);
        result(get("/api/users/me"), userId, 401);
        result(post("/api/auth/login").contentType("application/json").content("{\"email\":\"new@example.test\",\"password\":\"test-password\"}"), null, 401);
        result(post("/api/auth/login").contentType("application/json").content("{\"email\":\"NEW@example.test\",\"password\":\"replacement-password\"}"), null, 200);
    }

    @Test
    void bookingReadQueryCountIsBoundedAndRecommendationsAreStable() throws Exception {
        result(post("/api/bookings").contentType("application/json").content(bookingBody(ROOM, 2, null)), USER, 200);
        for (int i = 1; i <= 20; i++) {
            String body = bookingBody(ROOM, 2, null)
                    .replace("2027-01-02", LocalDate.of(2027, 1, 2).plusDays(i * 3L).toString())
                    .replace("2027-01-04", LocalDate.of(2027, 1, 4).plusDays(i * 3L).toString());
            result(post("/api/bookings").contentType("application/json").content(body), USER, 200);
        }
        var stats = emf.unwrap(SessionFactory.class).getStatistics(); stats.clear();
        assertEquals(1, result(get("/api/bookings").param("size", "1"), USER, 200).path("content").size());
        long singleCount = stats.getPrepareStatementCount();
        stats.clear();
        assertEquals(20, result(get("/api/bookings").param("size", "20"), USER, 200).path("content").size());
        // Includes one DB lookup by the JWT authentication filter.
        assertTrue(stats.getPrepareStatementCount() <= 6, "SQL count=" + stats.getPrepareStatementCount());
        assertTrue(stats.getPrepareStatementCount() <= singleCount, "SQL count must not grow with page size");
        JsonNode first = result(get("/api/recommendations").param("guests", "4"), USER, 200);
        assertEquals(first, result(get("/api/recommendations").param("guests", "4"), USER, 200));
        jdbc.update("update accommodations set status='inactive' where id=?", OTHER_STAY);
        assertEquals(1, result(get("/api/recommendations").param("guests", "4"), null, 200).size());
        sqlCounter.reset();
        result(get("/api/accommodations/" + STAY + "/rooms").param("checkIn", "2027-02-02").param("checkOut", "2027-02-04").param("guests", "4"), null, 200);
        long smallAvailabilityCount = sqlCounter.count();
        assertTrue(smallAvailabilityCount >= 2 && smallAvailabilityCount <= 3,
                "Real JDBC availability SQL count=" + smallAvailabilityCount);
        for (int i = 0; i < 20; i++) {
            jdbc.update("insert into room(id,accommodation_id,room_type_id,name,price,status,capacity,created_at) "
                    + "values(?,?,?,'Extra',100000,'available',4,?)", UUID.randomUUID(), STAY, TYPE, java.sql.Timestamp.from(clock.instant()));
        }
        sqlCounter.reset();
        assertTrue(result(get("/api/accommodations/" + STAY + "/rooms").param("checkIn", "2027-02-02")
                .param("checkOut", "2027-02-04").param("guests", "4"), null, 200).path("content").size() >= 20);
        assertEquals(smallAvailabilityCount, sqlCounter.count(),
                "Real JDBC availability SQL count must not grow with rooms");
    }

    @Test
    void managementStatisticsAreScopedAndDoNotMultiplyPaymentsByLegacyBookingLines() throws Exception {
        UUID first = UUID.fromString(result(post("/api/bookings").contentType("application/json")
                .content(bookingBody(ROOM, 2, null)), USER, 200).path("id").asText());
        String otherBody = bookingBody(OTHER_ROOM, 2, null).replace(STAY.toString(), OTHER_STAY.toString());
        UUID second = UUID.fromString(result(post("/api/bookings").contentType("application/json")
                .content(otherBody), OTHER, 200).path("id").asText());
        var firstPayment = result(post("/api/bookings/" + first + "/payments"), USER, 200);
        var secondPayment = result(post("/api/bookings/" + second + "/payments"), OTHER, 200);
        assertEquals(200, signedWebhook(webhook(firstPayment.path("paymentCode").asText(), 200000, 1009)).getResponse().getStatus());
        assertEquals(200, signedWebhook(webhook(secondPayment.path("paymentCode").asText(), 200000, 1010)).getResponse().getStatus());
        // Legacy bookings can have several lines; a scope join must count the booking/payment once.
        jdbc.update("insert into booking_details(id,booking_id,accommodation_snapshot_id,room_snapshot_id,check_in_date,"
                + "check_out_date,quantity,guests,subtotal) select ?,booking_id,accommodation_snapshot_id,room_snapshot_id,"
                + "check_in_date+400,check_out_date+400,quantity,guests,subtotal from booking_details where booking_id=?",
                UUID.randomUUID(), first);
        String later = bookingBody(ROOM, 2, null).replace("2027-01-02", "2027-02-02").replace("2027-01-04", "2027-02-04");
        UUID cancelled = UUID.fromString(result(post("/api/bookings").contentType("application/json").content(later), USER, 200).path("id").asText());
        result(post("/api/bookings/" + cancelled + "/cancel"), USER, 200);
        JsonNode own = result(get("/api/partner/statistics"), PARTNER, 200);
        assertEquals(2, own.path("totalBookings").asInt());
        assertEquals(1, own.path("cancelledBookings").asInt());
        assertEquals(0, own.path("pendingBookings").asInt());
        assertEquals(200000, own.path("receivedRevenue").asInt());
        assertEquals(2, result(get("/api/partner/bookings").param("size", "1"), PARTNER, 200)
                .path("totalElements").asInt());
        assertEquals(1, result(get("/api/partner/bookings").param("status", "CONFIRMED"), PARTNER, 200)
                .path("totalElements").asInt());
        JsonNode ownPayments = result(get("/api/partner/payments").param("size", "1"), PARTNER, 200);
        assertEquals(1, ownPayments.path("totalElements").asInt());
        assertEquals(first.toString(), ownPayments.path("content").get(0).path("bookingId").asText());
        result(get("/api/partner/payments/" + secondPayment.path("id").asText()), PARTNER, 404);
        JsonNode other = result(get("/api/partner/statistics"), OTHER_PARTNER, 200);
        assertEquals(1, other.path("totalBookings").asInt());
        assertEquals(200000, other.path("receivedRevenue").asInt());
        JsonNode global = result(get("/api/admin/statistics"), ADMIN, 200);
        assertEquals(3, global.path("totalBookings").asInt());
        assertEquals(400000, global.path("receivedRevenue").asInt());
        assertEquals(3, result(get("/api/admin/bookings").param("size", "1"), ADMIN, 200)
                .path("totalElements").asInt());
        assertEquals(2, result(get("/api/admin/bookings").param("userId", USER.toString()), ADMIN, 200)
                .path("totalElements").asInt());
        assertEquals(1, result(get("/api/admin/bookings").param("status", "CANCELLED"), ADMIN, 200)
                .path("totalElements").asInt());
        assertEquals(1, result(get("/api/admin/bookings").param("status", "CANCELLED")
                .param("userId", USER.toString()), ADMIN, 200).path("totalElements").asInt());
        assertEquals(1, result(get("/api/admin/bookings").param("status", "CONFIRMED")
                .param("userId", USER.toString()), ADMIN, 200).path("totalElements").asInt());
        for (UUID actor : List.of(ADMIN, PARTNER)) {
            boolean admin = actor.equals(ADMIN);
            String route = admin ? "/api/admin/payments" : "/api/partner/payments";
            int visible = admin ? 2 : 1;
            assertEquals(visible, result(get(route).param("size", "1"), actor, 200).path("totalElements").asInt());
            assertEquals(visible, result(get(route).param("size", "1").param("status", "SUCCESS"), actor, 200)
                    .path("totalElements").asInt());
            assertEquals(0, result(get(route).param("size", "1").param("status", "PENDING"), actor, 200)
                    .path("totalElements").asInt());
            assertEquals(1, result(get(route).param("size", "1").param("bookingId", first.toString()), actor, 200)
                    .path("totalElements").asInt());
            assertEquals(1, result(get(route).param("size", "1").param("status", "SUCCESS")
                    .param("bookingId", first.toString()), actor, 200).path("totalElements").asInt());
            assertEquals(0, result(get(route).param("size", "1").param("status", "PENDING")
                    .param("bookingId", first.toString()), actor, 200).path("totalElements").asInt());
            assertEquals(admin ? 1 : 0, result(get(route).param("size", "1").param("bookingId", second.toString()), actor, 200)
                    .path("totalElements").asInt());
            assertEquals(admin ? 1 : 0, result(get(route).param("size", "1").param("status", "SUCCESS")
                    .param("bookingId", second.toString()), actor, 200).path("totalElements").asInt());
        }
        jdbc.update("update users set role='partner' where id=?", USER);
        JsonNode empty = result(get("/api/partner/statistics"), USER, 200);
        assertEquals(0, empty.path("totalBookings").asInt());
        assertEquals(0, empty.path("receivedRevenue").asInt());
    }

    @Test
    void everyManagementRouteEnforcesItsRoleThroughTheRealSecurityChain() throws Exception {
        int checked = 0;
        for (var mapping : routes.getHandlerMethods().keySet()) {
            for (String path : mapping.getPatternValues()) {
                if (!path.startsWith("/api/admin/") && !path.startsWith("/api/partner/")) continue;
                String concretePath = path.replaceAll("\\{[^}]+}", STAY.toString());
                for (var method : mapping.getMethodsCondition().getMethods()) {
                    var httpMethod = org.springframework.http.HttpMethod.valueOf(method.name());
                    result(request(httpMethod, concretePath), null, 401);
                    result(request(httpMethod, concretePath), USER, 403);
                    result(request(httpMethod, concretePath), path.startsWith("/api/admin/") ? PARTNER : ADMIN, 403);
                    checked++;
                }
            }
        }
        assertTrue(checked >= 30, "Must cover all registered management operations");
    }

    @Test
    void openApiCoversEveryApplicationRoute() throws Exception {
        JsonNode paths = json.readTree(java.nio.file.Files.readString(java.nio.file.Path.of("docs/openapi.yaml"))).path("paths");
        routes.getHandlerMethods().forEach((mapping, handler) -> {
            for (String path : mapping.getPatternValues()) {
                if (!path.startsWith("/api/")) continue;
                assertTrue(paths.has(path), "Undocumented route " + path);
                mapping.getMethodsCondition().getMethods().forEach(method ->
                        assertTrue(paths.path(path).has(method.name().toLowerCase()), "Undocumented method " + method + " " + path));
            }
        });
    }

    @Test
    void partnerPromotionsAreScopedNormalizedVersionedAndValidated() throws Exception {
        String body = promotionBody(STAY, " save20 ", 20, 0, 2, "2027-01-01");
        result(post("/api/partner/promotions").contentType("application/json").content(body), OTHER_PARTNER, 404);
        JsonNode promotion = result(post("/api/partner/promotions").contentType("application/json").content(body), PARTNER, 200);
        assertEquals("SAVE20", promotion.path("code").asText());
        String id = promotion.path("id").asText();
        result(post("/api/partner/promotions").contentType("application/json").content(body), PARTNER, 409);
        assertEquals(1, result(get("/api/partner/promotions"), PARTNER, 200).path("totalElements").asInt());
        assertEquals(0, result(get("/api/partner/promotions"), OTHER_PARTNER, 200).path("totalElements").asInt());
        result(get("/api/partner/promotions").param("accommodationId", STAY.toString()), OTHER_PARTNER, 404);
        result(post("/api/partner/promotions/" + id + "/status").contentType("application/json")
                .content("{\"active\":false,\"version\":0}"), OTHER_PARTNER, 404);
        JsonNode disabled = result(post("/api/partner/promotions/" + id + "/status").contentType("application/json")
                .content("{\"active\":false,\"version\":0}"), PARTNER, 200);
        assertEquals(1, disabled.path("version").asLong());
        result(post("/api/partner/promotions/" + id + "/status").contentType("application/json")
                .content("{\"active\":true,\"version\":0}"), PARTNER, 409);
        result(post("/api/bookings/quote").contentType("application/json")
                .content(promotedBookingBody(ROOM, 2, null, "SAVE20")), USER, 409);
        for (String invalid : List.of(promotionBody(STAY, "INVALID", 81, 0, 2, "2027-01-01"),
                promotionBody(STAY, "INVALID", 20, -1, 2, "2027-01-01"),
                promotionBody(STAY, "INVALID", 20, 0, 0, "2027-01-01"),
                promotionBody(STAY, "INVALID", 20, 0, 2, "2026-12-31"))) {
            result(post("/api/partner/promotions").contentType("application/json").content(invalid), PARTNER, 400);
        }
    }

    @Test
    void quoteHasNoSideEffectsAndBothMinimumSpendsUseTheOriginalSubtotal() throws Exception {
        createPromotion("SAVE20", 20, 190000, 2);
        jdbc.update("update reward_catalog set min_spend=190000 where id=?", CATALOG);
        UUID voucher = redeem();
        String body = promotedBookingBody(ROOM, 2, voucher, " save20 ");
        JsonNode quote = result(post("/api/bookings/quote").contentType("application/json").content(body), USER, 200);
        assertEquals(200000, quote.path("subtotal").asInt());
        assertEquals(40000, quote.path("promotionDiscountAmount").asInt());
        assertEquals(10000, quote.path("rewardDiscountAmount").asInt());
        assertEquals(50000, quote.path("discountAmount").asInt());
        assertEquals(150000, quote.path("totalPrice").asInt());
        for (String table : List.of("bookings", "booking_details", "accommodation_snapshot", "room_snapshot", "promotion_usage", "payments")) {
            assertEquals(0, jdbc.queryForObject("select count(*) from " + table, Integer.class), table + " changed during quote");
        }
        assertEquals("AVAILABLE", jdbc.queryForObject("select status from reward_vouchers where id=?", String.class, voucher));
        JsonNode held = result(post("/api/bookings").contentType("application/json").content(body), USER, 200);
        assertEquals(quote.path("totalPrice"), held.path("totalPrice"));
        assertEquals("SAVE20", held.path("promotionCode").asText());
        assertEquals(1, jdbc.queryForObject("select count(*) from promotion_usage where status='RESERVED'", Integer.class));
        assertEquals("RESERVED", jdbc.queryForObject("select status from reward_vouchers where id=?", String.class, voucher));
        result(post("/api/bookings/quote").contentType("application/json")
                .content(promotedBookingBody(OTHER_ROOM, 2, null, "SAVE20").replace(STAY.toString(), OTHER_STAY.toString())), OTHER, 409);
    }

    @Test
    void invalidStackedDiscountRollsBackTheBookingAndBothReservations() throws Exception {
        createPromotion("SAVE80", 80, 0, 1);
        jdbc.update("update reward_catalog set discount_amount=60000 where id=?", CATALOG);
        UUID voucher = redeem();
        String body = promotedBookingBody(ROOM, 2, voucher, "SAVE80");
        result(post("/api/bookings/quote").contentType("application/json").content(body), USER, 400);
        result(post("/api/bookings").contentType("application/json").content(body), USER, 400);
        assertEquals(0, jdbc.queryForObject("select count(*) from bookings", Integer.class));
        assertEquals(0, jdbc.queryForObject("select count(*) from promotion_usage", Integer.class));
        assertEquals(0, jdbc.queryForObject("select count(*) from room_snapshot", Integer.class));
        assertEquals("AVAILABLE", jdbc.queryForObject("select status from reward_vouchers where id=?", String.class, voucher));
        result(post("/api/bookings").contentType("application/json").content(promotedBookingBody(ROOM, 2, null, "SAVE80")), USER, 200);
    }

    @Test
    void stackedPaymentReplayUsesOneQuotaAndHonorsTheHeldPriceAfterExpiryAndDisable() throws Exception {
        createPromotion("SAVE20", 20, 0, 1);
        UUID voucher = redeem();
        clock.set(Instant.parse("2027-01-01T16:59:00Z"));
        JsonNode held = result(post("/api/bookings").contentType("application/json")
                .content(promotedBookingBody(ROOM, 2, voucher, "SAVE20")), USER, 200);
        String booking = held.path("id").asText();
        String promotion = held.path("promotionId").asText();
        result(post("/api/partner/promotions/" + promotion + "/status").contentType("application/json")
                .content("{\"active\":false,\"version\":0}"), PARTNER, 200);
        JsonNode payment = result(post("/api/bookings/" + booking + "/payments"), USER, 200);
        assertEquals(150000, payment.path("amount").asInt());
        clock.set(Instant.parse("2027-01-01T17:01:00Z")); // The promo date expired in Vietnam; the hold is still valid.
        String payload = webhook(payment.path("paymentCode").asText(), 150000, 1101);
        var callbacks = concurrent(4, () -> signedWebhook(payload));
        assertTrue(callbacks.stream().allMatch(r -> r.getResponse().getStatus() == 200));
        assertEquals("confirmed", jdbc.queryForObject("select status from bookings where id=?", String.class, UUID.fromString(booking)));
        assertEquals("USED", jdbc.queryForObject("select status from reward_vouchers where id=?", String.class, voucher));
        assertEquals(1, jdbc.queryForObject("select count(*) from promotion_usage where status='USED'", Integer.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from payment_incoming_transfers", Integer.class));
        assertEquals(150000, result(get("/api/partner/statistics"), PARTNER, 200).path("receivedRevenue").asInt());
        assertEquals(150000, result(get("/api/admin/statistics"), ADMIN, 200).path("receivedRevenue").asInt());
    }

    @Test
    void finalPromotionSlotIsAtomicAndCancellationOrExpiryReturnsCapacity() throws Exception {
        createPromotion("LASTONE", 20, 0, 1);
        java.util.concurrent.atomic.AtomicInteger index = new java.util.concurrent.atomic.AtomicInteger();
        var replies = concurrent(2, () -> mvc.perform(post("/api/bookings").header("Authorization", bearer(USER))
                .contentType("application/json").content(promotedBookingBody(index.getAndIncrement() == 0 ? ROOM : id(22), 1, null, "LASTONE"))).andReturn());
        assertEquals(1, replies.stream().filter(r -> r.getResponse().getStatus() == 200).count());
        assertEquals(1, replies.stream().filter(r -> r.getResponse().getStatus() == 409).count());
        UUID first = jdbc.queryForObject("select id from bookings", UUID.class);
        result(post("/api/bookings/" + first + "/cancel"), USER, 200);
        result(post("/api/bookings/" + first + "/cancel"), USER, 200);
        assertEquals("RELEASED", jdbc.queryForObject("select status from promotion_usage where booking_id=?", String.class, first));
        UUID expired = UUID.fromString(result(post("/api/bookings").contentType("application/json")
                .content(promotedBookingBody(ROOM, 1, null, "LASTONE")), USER, 200).path("id").asText());
        clock.set(clock.instant().plusSeconds(900));
        result(post("/api/bookings").contentType("application/json")
                .content(promotedBookingBody(ROOM, 1, null, "LASTONE")), OTHER, 200); // Scheduler has not released the old reservation yet.
        lifecycle.expire(expired);
        assertEquals("RELEASED", jdbc.queryForObject("select status from promotion_usage where booking_id=?", String.class, expired));
        JsonNode promo = result(get("/api/partner/promotions"), PARTNER, 200).path("content").get(0);
        assertEquals(1, promo.path("reserved").asInt()); assertEquals(0, promo.path("used").asInt());
    }

    private JsonNode createPromotion(String code, int percent, int minimum, int limit) throws Exception {
        return result(post("/api/partner/promotions").contentType("application/json")
                .content(promotionBody(STAY, code, percent, minimum, limit, "2027-01-01")), PARTNER, 200);
    }
    private String promotionBody(UUID accommodation, String code, int percent, int minimum, int limit, String validUntil) {
        return "{\"accommodationId\":\"" + accommodation + "\",\"code\":\"" + code + "\",\"title\":\"Partner offer\",\"discountPercent\":"
                + percent + ",\"minSpend\":" + minimum + ",\"usageLimit\":" + limit + ",\"validUntil\":\"" + validUntil + "\"}";
    }
    private String promotedBookingBody(UUID room, int guests, UUID voucher, String code) {
        String body = bookingBody(room, guests, voucher);
        return body.substring(0, body.length() - 1) + ",\"promotionCode\":\"" + code + "\"}";
    }

    private UUID redeem() throws Exception {
        return UUID.fromString(result(post("/api/rewards/redeem").contentType("application/json")
                .content("{\"catalogId\":\"" + CATALOG + "\",\"idempotencyKey\":\"" + UUID.randomUUID() + "\"}"), USER, 200).path("id").asText());
    }
    private JsonNode accountPost(String path, Map<String,String> body, int expected) throws Exception {
        return result(post("/api/auth/" + path).contentType("application/json").content(json.writeValueAsString(body)), null, expected);
    }

    private String delivered(boolean signup) {
        clock.set(clock.instant().plusSeconds(1));
        if (signup) signups.deliver(); else resets.deliver();
        String body = letter.getAndSet(null);
        assertNotNull(body);
        assertTrue(body.contains(signup ? "recovery=verify#" : "recovery=reset#"));
        return body.substring(body.indexOf('#') + 1).lines().findFirst().orElseThrow();
    }

    @Test
    void accountResetRotatesLinksRevokesSessionsAndExpires() throws Exception {
        var address = Map.of("email", USER + "@example.test");
        var unknown = accountPost("forgot-password", Map.of("email", "absent@example.test"), 200);
        assertEquals(unknown, accountPost("forgot-password", address, 200));
        String old = delivered(false);
        accountPost("forgot-password", address, 200);
        resets.deliver();
        assertNull(letter.get());
        clock.set(clock.instant().plusSeconds(60));
        accountPost("forgot-password", address, 200);
        String current = delivered(false);
        accountPost("reset-password", Map.of("token", old, "password", "replacement-password"), 400);
        var change = Map.of("token", current, "password", "replacement-password");
        accountPost("reset-password", change, 200);
        accountPost("reset-password", change, 400);
        result(get("/api/users/me"), USER, 401);
        accountPost("login", Map.of("email", address.get("email"), "password", "test-password"), 401);
        accountPost("login", Map.of("email", address.get("email"), "password", "replacement-password"), 200);
        accountPost("forgot-password", address, 200);
        String expired = delivered(false);
        clock.set(clock.instant().plusSeconds(900));
        accountPost("reset-password", Map.of("token", expired, "password", "another-password"), 400);
    }

    @Test
    void accountSignupExpiryResendAndOwnership() throws Exception {
        String email = "unverified@example.test";
        accountPost("register", Map.of("email", email, "password", "test-password", "fullName", "Tester"), 200);
        String old = delivered(true);
        clock.set(clock.instant().plusSeconds(1800));
        accountPost("verify-email", Map.of("token", old, "password", "test-password"), 400);
        accountPost("resend-verification", Map.of("email", email), 200);
        String current = delivered(true);
        accountPost("reset-password", Map.of("token", current, "password", "test-password"), 400);
        accountPost("verify-email", Map.of("token", current, "password", "wrong-password"), 401);
        accountPost("verify-email", Map.of("token", current, "password", "test-password"), 200);
    }

    @Test
    void accountResumeRefreshesQuoteAndProtectsBookingOwner() throws Exception {
        String body = bookingBody(ROOM, 2, null);
        String quote = "/api/bookings/quote";
        assertEquals(200000, result(post(quote).contentType("application/json").content(body), USER, 200).path("totalPrice").asInt());
        result(post("/api/auth/logout"), USER, 200);
        result(post(quote).contentType("application/json").content(body), USER, 401);
        jdbc.update("update room set price=140000 where id=?", ROOM);
        String jwt = "Bearer " + accountPost("login", Map.of("email", USER + "@example.test", "password", "test-password"), 200).path("token").asText();
        assertEquals(280000, result(post(quote).header("Authorization", jwt).contentType("application/json").content(body), null, 200).path("totalPrice").asInt());
        String id = result(post("/api/bookings").header("Authorization", jwt).contentType("application/json").content(body), null, 200).path("id").asText();
        result(get("/api/bookings/" + id), OTHER, 404);
        result(get("/api/bookings/" + id).header("Authorization", jwt), null, 200);
    }

    @Test
    void accountResetWorksForPartnerAndAdmin() throws Exception {
        for (UUID id : List.of(PARTNER, ADMIN)) {
            String email = id + "@example.test";
            accountPost("forgot-password", Map.of("email", email), 200);
            String token = delivered(false);
            accountPost("reset-password", Map.of("token", token, "password", "changed-password"), 200);
            result(get("/api/users/me"), id, 401);
            var user = accountPost("login", Map.of("email", email, "password", "changed-password"), 200).path("user");
            assertEquals(id.equals(ADMIN) ? "ADMIN" : "PARTNER", user.path("role").asText());
        }
    }

    @Test
    void multiRoomShorteningIsAppliedOnlyAfterAdminCompletesRefund() throws Exception {
        var request = json.createObjectNode().put("accommodationId", STAY.toString())
                .put("checkIn","2027-01-02").put("checkOut","2027-01-04").put("quantity",1).put("guests",2);
        request.putArray("roomIds").add(ROOM.toString()).add(id(22).toString());
        var booking = result(post("/api/bookings").contentType("application/json").content(request.toString()), USER, 200);
        assertEquals(2,booking.path("details").size());
        String path = "/api/bookings/" + booking.path("id").asText();
        var payment = result(post(path+"/payments"),USER,200);
        signedWebhook(webhook(payment.path("paymentCode").asText(),300000,84114));
        var body = json.createObjectNode().put("detailId",booking.path("details").get(0).path("id").asText())
                .put("roomId",booking.path("details").get(0).path("roomId").asText())
                .put("checkIn","2027-01-02").put("checkOut","2027-01-03");
        var quote = result(post(path+"/changes/quote").contentType("application/json").content(body.toString()), USER, 200);
        int delta = quote.path("delta").asInt();
        assertTrue(delta < 0);
        body.put("expectedSnapshotId",quote.path("snapshotId").asText()).put("expectedDelta",delta);
        result(post(path+"/changes").contentType("application/json").content(body.toString()), USER, 200);
        assertEquals(300000,result(get(path),USER,200).path("totalPrice").asInt());
        UUID anomaly = jdbc.queryForObject("select anomaly_id from stay_refund_allocations where booking_id=?",UUID.class,
                UUID.fromString(booking.path("id").asText()));
        var evidence = json.createObjectNode().put("note","Shorter stay").put("evidenceReference","BANK-84114")
                .put("expectedVersion",0).put("requestId",UUID.randomUUID().toString());
        var refund = result(post("/api/admin/payment-anomalies/"+anomaly+"/refunds").contentType("application/json")
                .content(evidence.toString()),ADMIN,200);
        int version=0;
        for (String action : new String[]{"approve","record-transfer","complete"}) {
            if (version>0) evidence.put("refundReference","REF-84114");
            evidence.put("expectedVersion",version++).put("requestId",UUID.randomUUID().toString());
            result(post("/api/admin/payment-refunds/"+refund.path("id").asText()+"/"+action)
                    .contentType("application/json").content(evidence.toString()),ADMIN,200);
        }
        assertEquals(300000+delta,result(get(path),USER,200).path("totalPrice").asInt());
    }

    @Test
    void expiredChangeLeavesOriginalPaidRoomAndRejectsLateTransfer() throws Exception {
        JsonNode booking = result(post("/api/bookings").contentType("application/json").content(bookingBody(ROOM, 2, null)), USER, 200);
        String path = "/api/bookings/" + booking.path("id").asText();
        JsonNode payment = result(post(path+"/payments"), USER, 200);
        signedWebhook(webhook(payment.path("paymentCode").asText(), 200000, 84111));
        JsonNode line = booking.path("details").get(0);
        var body = json.createObjectNode().put("detailId",line.path("id").asText()).put("roomId",ROOM.toString())
                .put("checkIn","2027-01-02").put("checkOut","2027-01-05");
        result(post(path+"/changes/quote").contentType("application/json").content(body.toString()), OTHER, 404);
        var quote = result(post(path+"/changes/quote").contentType("application/json").content(body.toString()), USER, 200);
        assertEquals(100000,quote.path("delta").asInt());
        body.put("expectedSnapshotId",quote.path("snapshotId").asText()).put("expectedDelta",1);
        result(post(path+"/changes").contentType("application/json").content(body.toString()), USER, 409);
        body.put("expectedDelta",100000);
        var hold = result(post(path+"/changes").contentType("application/json").content(body.toString()), USER, 200);
        assertEquals(200000,result(get(path),USER,200).path("totalPrice").asInt());
        String code=hold.path("payment").path("paymentCode").asText();
        assertFalse(code.isBlank());
        clock.set(Instant.parse("2027-01-01T01:00:00Z"));
        assertEquals(1, bookingJobs.expireChangePayments(clock.instant(),20));
        assertEquals(0, bookingJobs.expireChangePayments(clock.instant(),20));
        signedWebhook(webhook(code,100000,84117));
        assertEquals(200000,result(get(path),USER,200).path("totalPrice").asInt());
    }

    @Test
    void repricingDoesNotAlterExistingStayOrAcceptedChange() throws Exception {
        var booking = result(post("/api/bookings").contentType("application/json")
                .content(bookingBody(ROOM,2,null)),USER,200);
        String path = "/api/bookings/"+booking.path("id").asText();
        var initial = result(post(path+"/payments"),USER,200);
        signedWebhook(webhook(initial.path("paymentCode").asText(),200000,84501));
        var selection = json.createObjectNode().put("detailId",booking.at("/details/0/id").asText())
                .put("roomId",ROOM.toString()).put("checkIn","2027-01-02").put("checkOut","2027-01-05");
        var quote = result(post(path+"/changes/quote").contentType("application/json")
                .content(selection.toString()),USER,200);
        selection.put("expectedSnapshotId",quote.path("snapshotId").asText()).put("expectedDelta",100000);
        String rates="/api/partner/rooms/"+ROOM+"/calendar/prices";
        var update=json.createObjectNode().put("from","2027-01-03").put("until","2027-01-04")
                .put("price",150001).put("weekendsOnly",false);
        result(put(rates).contentType("application/json").content(update.toString()),PARTNER,200);
        assertEquals(200000,result(get(path),USER,200).path("totalPrice").asInt());
        result(post(path+"/changes").contentType("application/json").content(selection.toString()),USER,409);
        var fresh=result(post(path+"/changes/quote").contentType("application/json")
                .content(selection.toString()),USER,200);
        assertEquals(150001,fresh.path("delta").asInt());
        selection.put("expectedDelta",150001);
        var change=result(post(path+"/changes").contentType("application/json")
                .content(selection.toString()),USER,200);
        update.put("price",180000);
        result(put(rates).contentType("application/json").content(update.toString()),PARTNER,200);
        signedWebhook(webhook(change.at("/payment/paymentCode").asText(),150001,84502));
        assertEquals(350001,result(get(path),USER,200).path("totalPrice").asInt());
    }

    @Test
    void changeRequiresExactPaymentAndKeepsOriginalUntilConfirmed() throws Exception {
        JsonNode booking = result(post("/api/bookings").contentType("application/json").content(bookingBody(ROOM, 2, null)), USER, 200);
        String path = "/api/bookings/" + booking.path("id").asText();
        JsonNode payment = result(post(path+"/payments"), USER, 200);
        signedWebhook(webhook(payment.path("paymentCode").asText(), 200000, 84111));
        JsonNode line = booking.path("details").get(0);
        var body = json.createObjectNode().put("detailId",line.path("id").asText()).put("roomId",ROOM.toString())
                .put("checkIn","2027-01-02").put("checkOut","2027-01-05");
        result(post(path+"/changes/quote").contentType("application/json").content(body.toString()), OTHER, 404);
        var quote = result(post(path+"/changes/quote").contentType("application/json").content(body.toString()), USER, 200);
        assertEquals(100000,quote.path("delta").asInt());
        body.put("expectedSnapshotId",quote.path("snapshotId").asText()).put("expectedDelta",1);
        result(post(path+"/changes").contentType("application/json").content(body.toString()), USER, 409);
        body.put("expectedDelta",100000);
        var hold = result(post(path+"/changes").contentType("application/json").content(body.toString()), USER, 200);
        assertEquals(200000,result(get(path),USER,200).path("totalPrice").asInt());
        String code=hold.path("payment").path("paymentCode").asText();
        assertFalse(code.isBlank());
        signedWebhook(webhook(code,100001,84112));
        assertEquals(200000,result(get(path),USER,200).path("totalPrice").asInt());
        signedWebhook(webhook(code,100000,84113));
        signedWebhook(webhook(code,100000,84113));
        var updated=result(get(path),USER,200);
        assertEquals(300000,updated.path("totalPrice").asInt());
        assertEquals("2027-01-05",updated.path("details").get(0).path("checkOutDate").asText());
    }

    private void recordVisit(UUID booking, UUID partner, String action) throws Exception {
        var id=jdbc.queryForObject("select id from booking_details where booking_id=?", UUID.class, booking);
        String body=json.writeValueAsString(Map.of("detailId",id,"action",action));
        result(post("/api/partner/bookings/"+booking+"/stay").contentType("application/json").content(body),partner,200);
    }

    private String bookingBody(UUID room, int guests, UUID voucher) {
        return "{\"accommodationId\":\"" + STAY + "\",\"roomId\":\"" + room
                + "\",\"checkIn\":\"2027-01-02\",\"checkOut\":\"2027-01-04\",\"quantity\":1,\"guests\":" + guests
                + (voucher == null ? "" : ",\"voucherId\":\"" + voucher + "\"") + "}";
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
    private JsonNode result(MockHttpServletRequestBuilder request, UUID user, int expected) throws Exception {
        if (user != null) request.header("Authorization", bearer(user));
        var response = mvc.perform(request).andReturn().getResponse();
        JsonNode body = json.readTree(response.getContentAsString());
        assertEquals(expected, response.getStatus(), "Response code=" + body.path("code").asText());
        return body.path("result");
    }
    private String bearer(UUID user) {
        UserRole role = user.equals(ADMIN) ? UserRole.ADMIN : user.equals(PARTNER) || user.equals(OTHER_PARTNER) ? UserRole.PARTNER : UserRole.CUSTOMER;
        return "Bearer " + jwt.generateToken(user, user + "@example.test", role, 0);
    }
    private static UUID id(int n) { return UUID.fromString(String.format("00000000-0000-0000-0000-%012d", n)); }
    private <T> List<T> concurrent(int size, Callable<T> work) throws Exception {
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            CountDownLatch start = new CountDownLatch(1);
            List<Future<T>> futures = new ArrayList<>();
            for (int i = 0; i < size; i++) futures.add(executor.submit(() -> { start.await(); return work.call(); }));
            start.countDown();
            List<T> results = new ArrayList<>();
            for (var future : futures) results.add(future.get(30, TimeUnit.SECONDS));
            return results;
        }
    }
    /** Scheduling is disabled in tests; drive the (production) outbox worker explicitly. */
    private io.github.hienpham0344.stayfinder.rewards.service.BookingRewardOutboxScheduler outboxWorker() {
        return new io.github.hienpham0344.stayfinder.rewards.service.BookingRewardOutboxScheduler(outboxRepository, rewardsService, clock);
    }

    @Test
    void expectedTotalPriceLockPreCheckInConfirmedCancelAndAdminRefundTransitionToRefunded() throws Exception {
        // 1) expectedTotalPrice mismatch -> 409 CONCURRENT_UPDATE; matching expectedTotalPrice -> 200
        String mismatchBody = "{\"accommodationId\":\"" + STAY + "\",\"roomId\":\"" + ROOM
                + "\",\"checkIn\":\"2027-01-05\",\"checkOut\":\"2027-01-07\",\"quantity\":1,\"guests\":2,\"expectedTotalPrice\":150000}";
        result(post("/api/bookings").contentType("application/json").content(mismatchBody), USER, 409);

        // Redeem a voucher (10,000 VND off) + create a partner promo (10% off = 20,000 VND off on 200,000 subtotal -> 170,000 total)
        JsonNode voucher = result(post("/api/rewards/redeem").contentType("application/json")
                .content("{\"catalogId\":\"" + CATALOG + "\",\"idempotencyKey\":\"" + UUID.randomUUID() + "\"}"), USER, 200);
        UUID voucherId = UUID.fromString(voucher.path("id").asText());
        result(post("/api/partner/promotions").contentType("application/json")
                .content("{\"accommodationId\":\"" + STAY + "\",\"code\":\"WAVE10\",\"title\":\"Wave 10%\",\"discountPercent\":10,"
                        + "\"minSpend\":100000,\"usageLimit\":5,\"validUntil\":\"2027-12-31\"}"), PARTNER, 200);

        String matchBody = "{\"accommodationId\":\"" + STAY + "\",\"roomId\":\"" + ROOM
                + "\",\"checkIn\":\"2027-01-05\",\"checkOut\":\"2027-01-07\",\"quantity\":1,\"guests\":2,"
                + "\"voucherId\":\"" + voucherId + "\",\"promotionCode\":\"WAVE10\",\"expectedTotalPrice\":170000}";
        UUID bookingId = UUID.fromString(result(post("/api/bookings").contentType("application/json").content(matchBody), USER, 200)
                .path("id").asText());

        // Per-user promo usage cap: second active booking by same user with WAVE10 on non-overlapping dates -> 409
        String duplicatePromoBody = "{\"accommodationId\":\"" + STAY + "\",\"roomId\":\"" + ROOM
                + "\",\"checkIn\":\"2027-01-10\",\"checkOut\":\"2027-01-12\",\"quantity\":1,\"guests\":2,\"promotionCode\":\"WAVE10\"}";
        result(post("/api/bookings").contentType("application/json").content(duplicatePromoBody), USER, 409);

        // Pay via memo-only SePay webhook (blank code, SF code inside content!)
        JsonNode payment = result(post("/api/bookings/" + bookingId + "/payments"), USER, 200);
        String payCode = payment.path("paymentCode").asText();
        String memoOnlyPayload = "{\"id\":8801,\"code\":\"\",\"content\":\"Chuyen khoan " + payCode + " dat phong\","
                + "\"transferAmount\":170000,\"accountNumber\":\"00000000\",\"transferType\":\"in\"}";
        assertEquals(200, signedWebhook(memoOnlyPayload).getResponse().getStatus());
        assertEquals("CONFIRMED", result(get("/api/bookings/" + bookingId), USER, 200).path("status").asText());

        // Insert a pending reward outbox row to verify cancellation voids unprocessed outbox obligations
        outboxRepository.insertIfAbsent(bookingId, USER, new java.math.BigDecimal("170000"), 1000L, clock.instant());
        assertEquals(1, jdbc.queryForObject("select count(*) from booking_reward_outbox where booking_id=?", Integer.class, bookingId));

        // If today >= checkIn (advance clock to 2027-01-05), cancelling CONFIRMED booking is rejected 409
        clock.set(Instant.parse("2027-01-05T02:00:00Z"));
        result(post("/api/bookings/" + bookingId + "/cancel"), USER, 409);

        // Before checkIn (2027-01-03 < 2027-01-05), cancelling CONFIRMED booking succeeds -> CANCELLED + refund anomaly + voucher/promo released + outbox voided
        clock.set(Instant.parse("2027-01-03T02:00:00Z"));
        JsonNode cancelled = result(post("/api/bookings/" + bookingId + "/cancel"), USER, 200);
        assertEquals("CANCELLED", cancelled.path("status").asText());
        assertEquals("AVAILABLE", jdbc.queryForObject("select status from reward_vouchers where id=?", String.class, voucherId));
        assertEquals("RELEASED", jdbc.queryForObject("select status from promotion_usage where booking_id=?", String.class, bookingId));
        assertEquals(0, jdbc.queryForObject("select count(*) from booking_reward_outbox where booking_id=?", Integer.class, bookingId));

        // User can now reuse WAVE10 and the restored voucher!
        result(post("/api/bookings").contentType("application/json").content(duplicatePromoBody), USER, 200);

        // Admin sees BOOKING_CANCELLED_REFUND case, creates & completes refund -> Payment transitions to REFUNDED!
        JsonNode cases = result(get("/api/admin/payment-anomalies").param("reason", "BOOKING_CANCELLED_REFUND")
                .param("bookingId", bookingId.toString()), ADMIN, 200);
        assertEquals(1, cases.path("content").size());
        JsonNode refundCase = cases.path("content").get(0);
        UUID anomalyId = UUID.fromString(refundCase.path("id").asText());
        long caseVersion = refundCase.path("version").asLong();
        assertEquals(170000L, refundCase.path("refundDueAmount").asLong());

        // Cannot DISMISS a case with refundDueAmount > 0
        result(post("/api/admin/payment-anomalies/" + anomalyId + "/actions").contentType("application/json")
                .content("{\"requestId\":\"" + UUID.randomUUID() + "\",\"expectedVersion\":" + caseVersion
                        + ",\"action\":\"DISMISS\",\"note\":\"try dismiss\"}"), ADMIN, 409);

        JsonNode createdRefund = result(post("/api/admin/payment-anomalies/" + anomalyId + "/refunds").contentType("application/json")
                .content("{\"requestId\":\"" + UUID.randomUUID() + "\",\"expectedVersion\":" + caseVersion
                        + ",\"note\":\"Pre-checkin cancellation refund\",\"evidenceReference\":\"REQ-1\"}"), ADMIN, 200);
        UUID refundId = UUID.fromString(createdRefund.path("id").asText());
        result(post("/api/admin/payment-refunds/" + refundId + "/approve").contentType("application/json")
                .content("{\"requestId\":\"" + UUID.randomUUID() + "\",\"expectedVersion\":0,"
                        + "\"note\":\"Approved refund\",\"evidenceReference\":\"BANK-8801\"}"), ADMIN, 200);

        result(post("/api/admin/payment-refunds/" + refundId + "/record-transfer").contentType("application/json")
                .content("{\"requestId\":\"" + UUID.randomUUID() + "\",\"expectedVersion\":1,"
                        + "\"refundReference\":\"SEPAY-REF-8801\",\"note\":\"Transferred back\",\"evidenceReference\":\"BANK-8801\"}"), ADMIN, 200);

        result(post("/api/admin/payment-refunds/" + refundId + "/complete").contentType("application/json")
                .content("{\"requestId\":\"" + UUID.randomUUID() + "\",\"expectedVersion\":2,"
                        + "\"refundReference\":\"SEPAY-REF-8801\",\"note\":\"Transferred back\",\"evidenceReference\":\"BANK-8801\"}"), ADMIN, 200);

        JsonNode refundedPayments = result(get("/api/admin/payments").param("status", "REFUNDED")
                .param("bookingId", bookingId.toString()), ADMIN, 200);
        assertEquals(1, refundedPayments.path("content").size());
        assertEquals("REFUNDED", refundedPayments.path("content").get(0).path("status").asText());
    }

    @Test
    void partnerBanSelfDealingReviewModerationDemotedReapplyPromotionBatchSqlAndLeftJoinVisibility() throws Exception {
        // 1) Partner cannot book their own hotel
        result(post("/api/bookings").contentType("application/json").content(bookingBody(ROOM, 2, null)), PARTNER, 403);

        // 2) Partner promotion listing executes O(1) bounded SQL queries across 8 promotions (no 2N+M N+1)
        for (int i = 0; i < 8; i++) {
            result(post("/api/partner/promotions").contentType("application/json")
                    .content("{\"accommodationId\":\"" + STAY + "\",\"code\":\"PROMO" + i + "\",\"title\":\"Promo " + i
                            + "\",\"discountPercent\":10,\"minSpend\":50000,\"usageLimit\":10,\"validUntil\":\"2027-12-31\"}"), PARTNER, 200);
        }
        sqlCounter.reset();
        JsonNode promoPage = result(get("/api/partner/promotions"), PARTNER, 200);
        assertEquals(8, promoPage.path("content").size());
        assertTrue(sqlCounter.count() <= 6, "Partner promotions SQL count must be O(1), got=" + sqlCounter.count());

        // 3) Create booking hold & payment BEFORE partner ban, then disable PARTNER -> search hides STAY AND webhook opens refund case!
        UUID holdBooking = UUID.fromString(result(post("/api/bookings").contentType("application/json")
                .content(bookingBody(ROOM, 2, null)), USER, 200).path("id").asText());
        String payCode = result(post("/api/bookings/" + holdBooking + "/payments"), USER, 200).path("paymentCode").asText();

        jdbc.update("update users set enabled=false where id=?", PARTNER);
        assertEquals(1, result(get("/api/accommodations").param("guests", "2"), null, 200).path("content").size());
        result(get("/api/accommodations/" + STAY), null, 404);
        result(get("/api/accommodations/" + STAY + "/rooms").param("checkIn", "2027-03-01").param("checkOut", "2027-03-03"), null, 404);

        assertEquals(200, signedWebhook(webhook(payCode, 200000, 8802)).getResponse().getStatus());
        assertEquals("PENDING", jdbc.queryForObject("select status from bookings where id=?", String.class, holdBooking).toUpperCase());
        assertEquals(1, result(get("/api/admin/payment-anomalies").param("reason", "BOOKING_CONFIRMATION_BLOCKED")
                .param("bookingId", holdBooking.toString()), ADMIN, 200).path("content").size());
        jdbc.update("update users set enabled=true where id=?", PARTNER);

        // 4) Review moderation bypass & post-reply edit guard
        String otherStayBody = bookingBody(OTHER_ROOM, 2, null).replace(STAY.toString(), OTHER_STAY.toString())
                .replace("2027-01-02", "2027-01-01").replace("2027-01-04", "2027-01-02");
        UUID completedBooking = UUID.fromString(result(post("/api/bookings").contentType("application/json")
                .content(otherStayBody), USER, 200).path("id").asText());
        String completedPayCode = result(post("/api/bookings/" + completedBooking + "/payments"), USER, 200).path("paymentCode").asText();
        assertEquals(200, signedWebhook(webhook(completedPayCode, 100000, 8803)).getResponse().getStatus());
        clock.set(Instant.parse("2027-01-01T07:00:00Z"));
        recordVisit(completedBooking,OTHER_PARTNER,"IN");
        clock.set(Instant.parse("2027-01-02T05:00:00Z"));
        recordVisit(completedBooking,OTHER_PARTNER,"OUT");
        assertFalse(lifecycle.complete(completedBooking));

        JsonNode review = result(post("/api/accommodations/" + OTHER_STAY + "/reviews").contentType("application/json")
                .content("{\"bookingId\":\"" + completedBooking + "\",\"rating\":5,\"comment\":\"Nice stay\"}"), USER, 200);
        UUID reviewId = UUID.fromString(review.path("id").asText());
        // Partner replies -> customer can no longer silently edit review (409)
        jdbc.update("update reviews set reply='Thank you!', replied_at=? where id=?", java.sql.Timestamp.from(clock.instant()), reviewId);
        result(patch("/api/reviews/" + reviewId).contentType("application/json").content("{\"rating\":1,\"comment\":\"Bait switch\"}"), USER, 409);
        // Admin hides review -> customer cannot DELETE to re-post (403)
        jdbc.update("update reviews set hidden=true where id=?", reviewId);
        result(delete("/api/reviews/" + reviewId), USER, 403);

        // A first-time customer cannot bypass intake by calling the legacy endpoint.
        result(post("/api/partner-applications").contentType("application/json")
                .content("{\"businessName\":\"Fresh Co\",\"description\":\"No proof\"}"), OTHER, 403);
        // 5) Demoted Partner (role == CUSTOMER with historical APPROVED partner_application) can submit a fresh application
        jdbc.update("insert into partner_applications(id,user_id,business_name,description,status,created_at,version) values(?,?,'Old Co','Old','APPROVED',?,0)",
                UUID.randomUUID(), OTHER, java.sql.Timestamp.from(clock.instant()));
        JsonNode reapplied = result(post("/api/partner-applications").contentType("application/json")
                .content("{\"businessName\":\"Reapplied Co\",\"description\":\"Fresh hotel portfolio\"}"), OTHER, 200);
        assertEquals("PENDING", reapplied.path("status").asText());

        // 6) WEBHOOK_NATIVE observation-only transfer (no payment_transfer_reconciliation row) & transfer_id IS NULL legacy anomaly visible via LEFT JOIN
        UUID observedTransferId = UUID.randomUUID();
        jdbc.update("insert into payment_incoming_transfers(id,provider,provider_scope,provider_tx_id,source_tx_id,payment_code,"
                        + "amount,currency,transfer_type,source,payload_hash,created_at) values(?,'SEPAY','00000000','OBS-1','OBS-1','SFNONE',100000,'VND','IN','RECONCILIATION_POLL',?,?)",
                observedTransferId, "a".repeat(64), java.sql.Timestamp.from(clock.instant()));
        JsonNode observedTransfers = result(get("/api/admin/payment-transfers").param("disposition", "OBSERVED_ONLY"), ADMIN, 200);
        assertEquals(1, observedTransfers.path("content").size());

        jdbc.update("insert into payment_anomalies(id,reason,amount,created_at,case_status,version) values(?,'ACCOUNT_OR_DIRECTION_MISMATCH',50000,?,'LEGACY_REVIEW',0)",
                UUID.randomUUID(), java.sql.Timestamp.from(clock.instant()));
        JsonNode legacyCases = result(get("/api/admin/payment-anomalies").param("status", "LEGACY_REVIEW"), ADMIN, 200);
        assertEquals(1, legacyCases.path("content").size());
    }
}
