package io.github.hienpham0344.stayfinder.payment;

import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentCaseViews.RunView;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentReconciliationRun;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentReconciliationState;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentReconciliationRunRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentReconciliationStateRepository;
import io.github.hienpham0344.stayfinder.payment.service.*;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.http.HttpClient;
import java.net.http.HttpHeaders;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.AdditionalAnswers.returnsFirstArg;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class PaymentReconciliationServiceTest {
    private final Instant now = Instant.parse("2030-06-01T12:00:00Z");
    private final Clock clock = Clock.fixed(now, ZoneOffset.UTC);
    private final PaymentReconciliationStateRepository states = mock(PaymentReconciliationStateRepository.class);
    private final PaymentReconciliationRunRepository runs = mock(PaymentReconciliationRunRepository.class);
    private final SepayTransactionsClient client = mock(SepayTransactionsClient.class);
    private final IncomingTransferApplicationCoordinator coordinator = mock(IncomingTransferApplicationCoordinator.class);
    private final IncomingTransferIntakeService intake = mock(IncomingTransferIntakeService.class);
    private final PlatformTransactionManager txm = mock(PlatformTransactionManager.class);
    private final PaymentReconciliationState state = state();
    private final Map<UUID, PaymentReconciliationRun> store = new HashMap<>();

    private PaymentReconciliationState state() {
        PaymentReconciliationState s = new PaymentReconciliationState();
        s.setProviderScope("123"); s.setWatermarkAt(now.minus(Duration.ofHours(1))); s.setNextAttemptAt(now.minusSeconds(1));
        s.setNextRequestAt(now.minusSeconds(1));
        return s;
    }

    {
        when(txm.getTransaction(any())).thenReturn(mock(TransactionStatus.class));
        when(states.findForUpdate("123")).thenReturn(Optional.of(state));
        when(states.findById("123")).thenReturn(Optional.of(state));
        when(states.save(any())).then(returnsFirstArg());
        when(runs.saveAndFlush(any())).thenAnswer(i -> remember(i.getArgument(0)));
        when(runs.save(any())).thenAnswer(i -> remember(i.getArgument(0)));
        when(runs.findById(any())).thenAnswer(i -> Optional.ofNullable(store.get(i.<UUID>getArgument(0))));
        when(runs.findFirstByProviderScopeAndStatusIn(eq("123"), anyCollection())).thenAnswer(i -> store.values().stream()
                .filter(r -> List.of("QUEUED", "RUNNING").contains(r.getStatus())).findFirst());
    }

    private PaymentReconciliationRun remember(PaymentReconciliationRun r) {
        if (r.getId() == null) r.setId(UUID.randomUUID());
        store.put(r.getId(), r);
        return r;
    }

    private PaymentReconciliationService service(boolean enabled) {
        return service(enabled, "WEBHOOK_NATIVE");
    }

    private PaymentReconciliationService service(boolean enabled, String mode) {
        return new PaymentReconciliationService(states, runs, client, coordinator, intake, txm, clock, enabled, mode, "123",
                Duration.ofMinutes(2), Duration.ofMinutes(5));
    }

    private IncomingTransferFacts facts(String id) {
        return new IncomingTransferFacts("SEPAY", "123", id, id, "SF", null, null, "123", null, BigDecimal.TEN, null, "RECONCILIATION_POLL", "a".repeat(64), "{}");
    }

    @Test
    void shipsDisabledAndRefusesEveryEntryPointWith409() {
        PaymentReconciliationService off = service(false);
        assertFalse(off.enabled());
        assertEquals(ErrorCode.PAYMENT_RECONCILIATION_DISABLED, assertThrows(BusinessException.class, off::runNext).getErrorCode());
        assertEquals(ErrorCode.PAYMENT_RECONCILIATION_DISABLED, assertThrows(BusinessException.class,
                () -> off.requestRun(UUID.randomUUID(), now.minusSeconds(60), now, false)).getErrorCode());
        assertEquals("WEBHOOK_NATIVE", off.state().mode());
        off.scheduledPoll();
        verifyNoInteractions(client, coordinator, intake);
        assertEquals(409, ErrorCode.PAYMENT_RECONCILIATION_DISABLED.getStatus().value());
    }

    @Test
    void webhookNativeRecordsObservationsAndAdvancesWatermark() {
        IncomingTransferFacts first = facts("1");
        IncomingTransferFacts second = facts("2");
        when(client.fetch(eq("123"), any(), eq(now))).thenReturn(List.of(first, second));

        RunView run = service(true).runNext().orElseThrow();

        assertEquals("SUCCEEDED", run.status());
        assertEquals(1L, run.runFence());
        assertEquals(2, run.seenCount());
        verify(intake).record(first, true);
        verify(intake).record(second, true);
        verifyNoInteractions(coordinator);
        assertEquals(now, state.getWatermarkAt());
        assertNull(state.getLeaseOwner());
        assertEquals(now.plus(Duration.ofMinutes(5)), state.getNextAttemptAt());
        verify(client).fetch("123", now.minus(Duration.ofHours(1)).minus(Duration.ofMinutes(10)), now); // lookback overlap
    }

    @Test
    void verifiedSharedAppliesTransfers() {
        IncomingTransferFacts transfer = facts("1");
        when(client.fetch(eq("123"), any(), eq(now))).thenReturn(List.of(transfer));

        RunView run = service(true, "VERIFIED_SHARED").runNext().orElseThrow();

        assertEquals("SUCCEEDED", run.status());
        assertEquals(1, run.seenCount());
        verify(coordinator).handle(transfer);
        verifyNoInteractions(intake);
    }

    @Test
    void failedRunKeepsWatermarkBacksOffAndHonorsRetryAfter() {
        when(client.fetch(any(), any(), any())).thenThrow(new SepayClientException("SEPAY_RATE_LIMITED", Duration.ofSeconds(90), null));
        Instant watermark = state.getWatermarkAt();

        RunView run = service(true).runNext().orElseThrow();

        assertEquals("FAILED", run.status());
        assertEquals("SEPAY_RATE_LIMITED", run.lastErrorCode());
        assertEquals(watermark, state.getWatermarkAt());
        assertEquals(1, state.getFailureCount());
        assertEquals(now.plusSeconds(90), state.getNextRequestAt());
        assertNotNull(run.finishedAt());
        assertTrue(service(true).runNext().isEmpty()); // next_request_at honoured, no new run, no fetch
        verify(client, times(1)).fetch(any(), any(), any());
    }

    @Test
    void liveLeaseBlocksSecondRunnerButStaleLeaseIsTakenOverWithHigherFence() {
        PaymentReconciliationRun running = new PaymentReconciliationRun();
        running.setProviderScope("123"); running.setStatus("RUNNING"); running.setRunFence(4L);
        running.setWindowFrom(now.minusSeconds(600)); running.setWindowTo(now.minusSeconds(60)); running.setCreatedAt(now.minusSeconds(900));
        remember(running);
        state.setFence(4); state.setLeaseOwner(UUID.randomUUID()); state.setLeaseUntil(now.plusSeconds(30));

        assertTrue(service(true).runNext().isEmpty());
        verifyNoInteractions(client);

        state.setLeaseUntil(now.minusSeconds(1)); // owner died
        when(client.fetch(any(), any(), any())).thenReturn(List.of());
        RunView run = service(true).runNext().orElseThrow();
        assertEquals(running.getId(), run.id());
        assertEquals(5L, run.runFence());
        assertEquals("SUCCEEDED", run.status());
    }

    @Test
    void fencedOutRunnerCannotOverwriteTakeover() {
        when(client.fetch(any(), any(), any())).thenAnswer(i -> {
            state.setFence(state.getFence() + 1); // someone else took over while we were fetching
            state.setLeaseOwner(UUID.randomUUID());
            return List.of(facts("9"));
        });
        Instant watermark = state.getWatermarkAt();

        assertTrue(service(true).runNext().isEmpty());

        assertEquals(watermark, state.getWatermarkAt());
        assertEquals("RUNNING", store.values().iterator().next().getStatus());
        verifyNoInteractions(intake, coordinator);
    }

    @Test
    void contiguousManualRunCanAdvanceWatermark() {
        Instant watermark = state.getWatermarkAt();
        PaymentReconciliationService svc = service(true);
        assertEquals("QUEUED", svc.requestRun(UUID.randomUUID(), watermark, now, true).status());
        when(client.fetch("123", watermark, now)).thenReturn(List.of());

        assertEquals("SUCCEEDED", svc.runNext().orElseThrow().status());
        assertEquals(now, state.getWatermarkAt());
    }

    @Test
    void gappedManualRunIsAllowedOnlyWithoutWatermarkAdvancement() {
        Instant watermark = state.getWatermarkAt();
        Instant from = watermark.plusSeconds(1);
        PaymentReconciliationService svc = service(true);
        UUID actor = UUID.randomUUID();

        assertEquals(ErrorCode.VALIDATION_ERROR, assertThrows(BusinessException.class,
                () -> svc.requestRun(actor, from, now, true)).getErrorCode());
        verify(runs, never()).saveAndFlush(any());

        svc.requestRun(actor, from, now, false);
        assertEquals("SUCCEEDED", svc.runNext().orElseThrow().status());
        assertEquals(watermark, state.getWatermarkAt());
    }

    @Test
    void completionDoesNotAdvanceWatermarkForPreviouslyQueuedGappedRun() {
        Instant watermark = state.getWatermarkAt();
        PaymentReconciliationService svc = service(true);
        RunView queued = svc.requestRun(UUID.randomUUID(), watermark.plusSeconds(1), now, false);
        store.get(queued.id()).setAdvancesWatermark(true);

        assertEquals("SUCCEEDED", svc.runNext().orElseThrow().status());
        assertEquals(watermark, state.getWatermarkAt());
    }

    @Test
    void bisectsFullWindowAndDrainsBothSubWindowsBeforeAdvancing() {
        Instant from = now.minusSeconds(60);
        state.setWatermarkAt(from);
        Instant midpoint = now.minusSeconds(30);
        Instant rightFrom = midpoint.plusSeconds(1);
        IncomingTransferFacts first = facts("1");
        IncomingTransferFacts second = facts("2");
        PaymentReconciliationService svc = service(true);
        svc.requestRun(UUID.randomUUID(), from, now, true);
        when(client.fetch("123", from, now)).thenThrow(new SepayClientException("SEPAY_WINDOW_TOO_LARGE", null, null));
        when(client.fetch("123", from, midpoint)).thenReturn(List.of(first));
        when(client.fetch("123", rightFrom, now)).thenAnswer(call -> {
            assertEquals(from, state.getWatermarkAt());
            return List.of(second);
        });

        RunView run = svc.runNext().orElseThrow();

        assertEquals("SUCCEEDED", run.status());
        assertEquals(2, run.seenCount());
        assertEquals(now, state.getWatermarkAt());
        var order = inOrder(client, intake);
        order.verify(client).fetch("123", from, now);
        order.verify(client).fetch("123", from, midpoint);
        order.verify(intake).record(first, true);
        order.verify(client).fetch("123", rightFrom, now);
        order.verify(intake).record(second, true);
        verifyNoMoreInteractions(client, intake);
    }

    @Test
    void saturatedOneSecondWindowFailsWithoutAdvancingWatermark() {
        state.setWatermarkAt(now.minusSeconds(3));
        Instant watermark = state.getWatermarkAt();
        Instant midpoint = now.minusSeconds(2);
        PaymentReconciliationService svc = service(true);
        svc.requestRun(UUID.randomUUID(), watermark, now, true);
        when(client.fetch("123", watermark, now)).thenThrow(new SepayClientException("SEPAY_WINDOW_TOO_LARGE", null, null));
        when(client.fetch("123", watermark, midpoint)).thenReturn(List.of(facts("1")));
        when(client.fetch("123", midpoint.plusSeconds(1), now))
                .thenThrow(new SepayClientException("SEPAY_WINDOW_TOO_LARGE", null, null));

        RunView run = svc.runNext().orElseThrow();

        assertEquals("FAILED", run.status());
        assertEquals("SEPAY_WINDOW_TOO_LARGE", run.lastErrorCode());
        assertEquals(1, run.seenCount());
        assertEquals(watermark, state.getWatermarkAt());
        verify(client, times(3)).fetch(any(), any(), any());
    }

    @Test
    void requestRunValidatesWindowAndAllowsOnlyOneActiveRun() {
        PaymentReconciliationService svc = service(true);
        UUID actor = UUID.randomUUID();
        assertEquals(ErrorCode.VALIDATION_ERROR, assertThrows(BusinessException.class, () -> svc.requestRun(actor, now, now.minusSeconds(1), false)).getErrorCode());
        assertEquals(ErrorCode.VALIDATION_ERROR, assertThrows(BusinessException.class,
                () -> svc.requestRun(actor, now.minus(Duration.ofDays(30)), now, false)).getErrorCode());

        RunView queued = svc.requestRun(actor, now.minusSeconds(3600), now, false);
        assertEquals("QUEUED", queued.status());
        assertNull(queued.runFence());
        assertEquals(ErrorCode.RESOURCE_CONFLICT, assertThrows(BusinessException.class,
                () -> svc.requestRun(actor, now.minusSeconds(3600), now, false)).getErrorCode());
    }

    // ---- client ----
    @SuppressWarnings("unchecked")
    private SepayTransactionsClient httpClient(int status, String body, Map<String, List<String>> headers) throws Exception {
        HttpClient http = mock(HttpClient.class);
        HttpResponse<String> response = mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(status);
        when(response.body()).thenReturn(body);
        when(response.headers()).thenReturn(HttpHeaders.of(headers, (a, b) -> true));
        when(http.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class))).thenReturn(response);
        return new SepayTransactionsClient(http, JsonMapper.builder().build(), "https://sepay.test", "token", Duration.ofSeconds(1));
    }

    @Test
    void clientKeepsOnlyIntegralIncomingTransfersAndMapsErrors() throws Exception {
        String body = "{\"transactions\":[{\"id\":\"11\",\"amount_in\":\"500000.00\",\"code\":\"SF1\",\"account_number\":\"123\","
                + "\"transaction_date\":\"2030-06-01 19:00:00\"},{\"id\":\"12\",\"amount_in\":\"0.00\"},{\"id\":\"13\",\"amount_in\":\"10.50\"}]}";
        List<IncomingTransferFacts> out = httpClient(200, body, Map.of()).fetch("123", now.minusSeconds(60), now);
        assertEquals(1, out.size());
        assertEquals("11", out.get(0).providerTxId());
        assertEquals(new BigDecimal("500000"), out.get(0).amount());
        assertEquals(Instant.parse("2030-06-01T12:00:00Z"), out.get(0).occurredAt());
        assertEquals("RECONCILIATION_POLL", out.get(0).source());

        SepayClientException limited = assertThrows(SepayClientException.class,
                () -> httpClient(429, "", Map.of("Retry-After", List.of("30"))).fetch("123", now.minusSeconds(60), now));
        assertEquals(Duration.ofSeconds(30), limited.retryAfter());
        assertEquals("SEPAY_HTTP_500", assertThrows(SepayClientException.class,
                () -> httpClient(500, "", Map.of()).fetch("123", now.minusSeconds(60), now)).code());
        assertEquals("SEPAY_BAD_RESPONSE", assertThrows(SepayClientException.class,
                () -> httpClient(200, "{}", Map.of()).fetch("123", now.minusSeconds(60), now)).code());
    }

    @Test
    void fullProviderPageSignalsTruncationBeforeFiltering() throws Exception {
        String body = "{\"transactions\":[" + "{},".repeat(4999) + "{}]}";
        assertEquals("SEPAY_WINDOW_TOO_LARGE", assertThrows(SepayClientException.class,
                () -> httpClient(200, body, Map.of()).fetch("123", now.minusSeconds(60), now)).code());
    }
}
