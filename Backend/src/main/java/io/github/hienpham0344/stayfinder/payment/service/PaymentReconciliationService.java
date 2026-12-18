package io.github.hienpham0344.stayfinder.payment.service;

import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.common.validation.Paging;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentCaseViews.ReconciliationState;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentCaseViews.RunView;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentReconciliationRun;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentReconciliationState;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentReconciliationRunRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentReconciliationStateRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Leased SePay polling reconciliation. Ships disabled; every state change happens in a short transaction under the
 * state-row lock and is fenced by a monotonically increasing {@code fence}, so a stale runner cannot overwrite a takeover.
 */
@Service
public class PaymentReconciliationService {
    private static final Logger log = LoggerFactory.getLogger(PaymentReconciliationService.class);
    static final Duration MAX_WINDOW = Duration.ofDays(7);
    static final Duration LOOKBACK = Duration.ofMinutes(10);
    static final int HEARTBEAT_EVERY = 25;
    private static final int MAX_FETCH_WINDOWS = 64;

    private final PaymentReconciliationStateRepository states;
    private final PaymentReconciliationRunRepository runs;
    private final SepayTransactionsClient client;
    private final IncomingTransferApplicationCoordinator coordinator;
    private final IncomingTransferIntakeService intake;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final boolean enabled;
    private final boolean schedulingEnabled;
    private final String mode;
    private final String scope;
    private final Duration lease;
    private final Duration interval;

    public PaymentReconciliationService(PaymentReconciliationStateRepository states, PaymentReconciliationRunRepository runs,
                                        SepayTransactionsClient client, IncomingTransferApplicationCoordinator coordinator,
                                        IncomingTransferIntakeService intake, PlatformTransactionManager txManager, Clock clock,
                                        boolean enabled, String mode, String scope, Duration lease, Duration interval) {
        this(states, runs, client, coordinator, intake, txManager, clock, enabled, true, mode, scope, lease, interval);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public PaymentReconciliationService(PaymentReconciliationStateRepository states, PaymentReconciliationRunRepository runs,
                                        SepayTransactionsClient client, IncomingTransferApplicationCoordinator coordinator,
                                        IncomingTransferIntakeService intake, PlatformTransactionManager txManager, Clock clock,
                                        @Value("${stayfinder.payment.reconciliation.enabled:false}") boolean enabled,
                                        @Value("${stayfinder.scheduling.enabled:true}") boolean schedulingEnabled,
                                        @Value("${stayfinder.payment.reconciliation.mode:WEBHOOK_NATIVE}") String mode,
                                        @Value("${stayfinder.payment.sepay.bank-account-number:${SEPAY_BANK_ACCOUNT_NUMBER:}}") String scope,
                                        @Value("${stayfinder.payment.reconciliation.lease:PT2M}") Duration lease,
                                        @Value("${stayfinder.payment.reconciliation.interval:PT5M}") Duration interval) {
        this.states = states; this.runs = runs; this.client = client; this.coordinator = coordinator;
        this.intake = intake;
        this.tx = new TransactionTemplate(txManager); this.clock = clock; this.enabled = enabled;
        this.schedulingEnabled = schedulingEnabled; this.mode = mode;
        this.scope = scope; this.lease = lease; this.interval = interval;
    }

    public boolean enabled() { return enabled; }

    public ReconciliationState state() {
        return tx.execute(s -> states.findById(scope).map(this::view)
                .orElse(new ReconciliationState(scope, mode, enabled, null, null, 0, 0, null)));
    }

    public Page<RunView> runs(int page, int size) {
        return tx.execute(s -> runs.findAll(Paging.newest(page, size)).map(this::view));
    }

    /** Admin-requested backfill window; queued, executed by the next runNext(). Does not move the watermark unless asked. */
    public RunView requestRun(UUID actorId, Instant from, Instant to, boolean advancesWatermark) {
        requireEnabled();
        if (actorId == null || from == null || to == null || !from.isBefore(to) || Duration.between(from, to).compareTo(MAX_WINDOW) > 0
                || to.isAfter(clock.instant().plusSeconds(60))) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        return tx.execute(s -> {
            ensureState();
            Instant watermark = states.findForUpdate(scope).orElseThrow().getWatermarkAt();
            if (advancesWatermark && watermark != null && from.isAfter(watermark)) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR);
            }
            if (runs.findFirstByProviderScopeAndStatusIn(scope, List.of(PaymentReconciliationRun.QUEUED, PaymentReconciliationRun.RUNNING)).isPresent()) {
                throw new BusinessException(ErrorCode.RESOURCE_CONFLICT);
            }
            return view(runs.saveAndFlush(newRun(actorId, from, to, advancesWatermark)));
        });
    }

    @Scheduled(fixedDelayString = "${stayfinder.payment.reconciliation.poll-delay-ms:60000}")
    public void scheduledPoll() {
        if (!schedulingEnabled || !enabled || scope.isBlank()) return;
        try {
            runNext();
        } catch (RuntimeException exception) {
            log.warn("Reconciliation poll failed", exception);
        }
    }

    /** Claims (or takes over a stale) run and executes it. Empty when disabled-by-lease/backoff/nothing to do. */
    public Optional<RunView> runNext() {
        requireEnabled();
        UUID owner = UUID.randomUUID();
        Claim claim = tx.execute(s -> claim(owner));
        if (claim == null) return Optional.empty();
        boolean applyTransfers = "VERIFIED_SHARED".equals(mode);
        Deque<Window> pending = new ArrayDeque<>();
        pending.push(new Window(claim.from(), claim.to()));
        int windowCount = 1;
        int seen = 0;
        try {
            while (!pending.isEmpty()) {
                if (!heartbeat(claim, owner)) return Optional.empty();
                Window window = pending.pop();
                List<IncomingTransferFacts> facts;
                try {
                    facts = client.fetch(scope, window.from(), window.to());
                } catch (SepayClientException exception) {
                    long seconds = Duration.between(window.from(), window.to()).getSeconds();
                    if (!SepayTransactionsClient.WINDOW_TOO_LARGE.equals(exception.code())
                            || seconds <= 1 || windowCount + 2 > MAX_FETCH_WINDOWS) {
                        throw exception;
                    }
                    // SePay date filters use inclusive boundaries at second precision.
                    Instant midpoint = window.from().plusSeconds(seconds / 2).truncatedTo(ChronoUnit.SECONDS);
                    pending.push(new Window(midpoint.plusSeconds(1), window.to()));
                    pending.push(new Window(window.from(), midpoint));
                    windowCount += 2;
                    continue;
                }
                int sinceHeartbeat = HEARTBEAT_EVERY;
                for (IncomingTransferFacts transfer : facts) {
                    if (sinceHeartbeat == HEARTBEAT_EVERY) {
                        if (!heartbeat(claim, owner)) return Optional.empty();
                        sinceHeartbeat = 0;
                    }
                    if (applyTransfers) {
                        coordinator.handle(transfer);
                    } else {
                        intake.record(transfer, true);
                    }
                    seen++;
                    sinceHeartbeat++;
                }
            }
            return finish(claim, owner, seen, null, null);
        } catch (SepayClientException exception) {
            return finish(claim, owner, seen, exception.code(), exception.retryAfter());
        } catch (BusinessException exception) {
            return finish(claim, owner, seen, exception.getErrorCode().name(), null);
        } catch (RuntimeException exception) {
            log.warn("Reconciliation run {} failed", claim.runId(), exception);
            return finish(claim, owner, seen, "INTERNAL_ERROR", null);
        }
    }

    private record Claim(UUID runId, long fence, Instant from, Instant to) { }
    private record Window(Instant from, Instant to) { }

    private Claim claim(UUID owner) {
        Instant now = clock.instant();
        ensureState();
        PaymentReconciliationState st = states.findForUpdate(scope).orElseThrow();
        if (st.getLeaseUntil() != null && st.getLeaseUntil().isAfter(now)) return null; // live lease held elsewhere
        if (now.isBefore(st.getNextRequestAt())) return null;
        PaymentReconciliationRun run = runs.findFirstByProviderScopeAndStatusIn(scope,
                List.of(PaymentReconciliationRun.QUEUED, PaymentReconciliationRun.RUNNING)).orElse(null);
        if (run == null) {
            if (now.isBefore(st.getNextAttemptAt())) return null;
            run = runs.saveAndFlush(newRun(null, st.getWatermarkAt().minus(LOOKBACK), now, true));
        }
        long fence = st.getFence() + 1; // stale RUNNING takeover and fresh claim both bump the fence
        st.setFence(fence); st.setLeaseOwner(owner); st.setLeaseUntil(now.plus(lease));
        run.setStatus(PaymentReconciliationRun.RUNNING); run.setRunFence(fence);
        states.save(st); runs.save(run);
        return new Claim(run.getId(), fence, run.getWindowFrom(), run.getWindowTo());
    }

    private boolean heartbeat(Claim claim, UUID owner) {
        return Boolean.TRUE.equals(tx.execute(s -> {
            PaymentReconciliationState st = states.findForUpdate(scope).orElseThrow();
            if (st.getFence() != claim.fence() || !owner.equals(st.getLeaseOwner())) return false; // fenced out
            st.setLeaseUntil(clock.instant().plus(lease));
            states.save(st);
            return true;
        }));
    }

    private Optional<RunView> finish(Claim claim, UUID owner, int seen, String errorCode, Duration retryAfter) {
        return Optional.ofNullable(tx.execute(s -> {
            Instant now = clock.instant();
            PaymentReconciliationState st = states.findForUpdate(scope).orElseThrow();
            if (st.getFence() != claim.fence() || !owner.equals(st.getLeaseOwner())) return null; // taken over: discard
            PaymentReconciliationRun run = runs.findById(claim.runId()).orElseThrow();
            run.setSeenCount(seen); run.setFinishedAt(now);
            st.setLeaseOwner(null); st.setLeaseUntil(null);
            if (errorCode == null) {
                run.setStatus(PaymentReconciliationRun.SUCCEEDED);
                Instant watermark = st.getWatermarkAt();
                if (run.isAdvancesWatermark() && (watermark == null
                        || (!run.getWindowFrom().isAfter(watermark) && run.getWindowTo().isAfter(watermark)))) {
                    st.setWatermarkAt(run.getWindowTo());
                }
                st.setFailureCount(0);
                st.setNextAttemptAt(now.plus(interval));
            } else {
                run.setStatus(PaymentReconciliationRun.FAILED); run.setLastErrorCode(errorCode);
                int failures = st.getFailureCount() + 1;
                st.setFailureCount(failures);
                st.setNextAttemptAt(now.plus(interval.multipliedBy(1L << Math.min(failures, 5))));
                if (retryAfter != null) st.setNextRequestAt(now.plus(retryAfter));
            }
            states.save(st);
            return view(runs.save(run));
        }));
    }

    private PaymentReconciliationRun newRun(UUID actor, Instant from, Instant to, boolean advances) {
        PaymentReconciliationRun run = new PaymentReconciliationRun();
        run.setProviderScope(scope); run.setRequestedBy(actor); run.setStatus(PaymentReconciliationRun.QUEUED);
        run.setWindowFrom(from); run.setWindowTo(to); run.setAdvancesWatermark(advances); run.setCreatedAt(clock.instant());
        return run;
    }

    private void ensureState() { states.insertOnce(scope, clock.instant()); }

    private void requireEnabled() {
        if (!enabled) throw new BusinessException(ErrorCode.PAYMENT_RECONCILIATION_DISABLED);
        if (scope.isBlank()) throw new BusinessException(ErrorCode.PAYMENT_RECONCILIATION_DISABLED);
    }

    private ReconciliationState view(PaymentReconciliationState s) {
        return new ReconciliationState(s.getProviderScope(), mode, enabled, s.getWatermarkAt(), s.getLeaseUntil(), s.getFence(),
                s.getFailureCount(), s.getNextAttemptAt());
    }

    private RunView view(PaymentReconciliationRun r) {
        return new RunView(r.getId(), r.getProviderScope(), r.getStatus(), r.getWindowFrom(), r.getWindowTo(),
                r.isAdvancesWatermark(), r.getRunFence(), r.getSeenCount(), r.getLastErrorCode(), r.getCreatedAt(), r.getFinishedAt());
    }
}
