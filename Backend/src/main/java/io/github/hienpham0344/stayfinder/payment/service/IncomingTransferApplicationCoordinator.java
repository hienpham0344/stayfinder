package io.github.hienpham0344.stayfinder.payment.service;

import io.github.hienpham0344.stayfinder.payment.repository.PaymentTransferReconciliationRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.util.List;
import java.util.UUID;

/**
 * Non-transactional coordinator. Intake audits identity conflicts in Tx A. Other transfers proceed to
 * Tx B (apply) and, on failure, Tx C (case or retry).
 * Never throws after Tx A commits so the webhook can answer 200.
 */
@Service
public class IncomingTransferApplicationCoordinator {
    private static final Logger log = LoggerFactory.getLogger(IncomingTransferApplicationCoordinator.class);
    private final IncomingTransferIntakeService intake;
    private final IncomingTransferApplicationService application;
    private final IncomingTransferCaseService cases;
    private final PaymentTransferReconciliationRepository projections;
    private final Clock clock;

    public IncomingTransferApplicationCoordinator(IncomingTransferIntakeService intake,
                                                  IncomingTransferApplicationService application,
                                                  IncomingTransferCaseService cases,
                                                  PaymentTransferReconciliationRepository projections, Clock clock) {
        this.intake = intake; this.application = application; this.cases = cases;
        this.projections = projections; this.clock = clock;
    }

    /** @throws io.github.hienpham0344.stayfinder.common.exception.BusinessException PAYMENT_INTAKE_UNAVAILABLE if Tx A fails. */
    public UUID handle(IncomingTransferFacts facts) {
        IncomingTransferIntakeService.IntakeResult result = intake.record(facts);
        if (!result.identityConflict()) process(result.transferId());
        return result.transferId();
    }

    /** Runs Tx B (+ Tx C on failure) for an already recorded transfer. */
    public void process(UUID transferId) {
        try {
            application.apply(transferId);
        } catch (TransferCaseException failure) {
            recordCase(transferId, failure);
        } catch (RuntimeException failure) {
            log.warn("Applying transfer {} failed; scheduling retry", transferId, failure);
            retryLater(transferId);
        }
    }

    /** Re-drives RECORDED transfers whose backoff elapsed. Returns how many were attempted. */
    public int retryDue(int limit) {
        List<UUID> ids = projections.findDueIds(clock.instant(), PageRequest.of(0, Math.max(1, Math.min(limit, 100))));
        ids.forEach(this::process);
        return ids.size();
    }

    private void recordCase(UUID transferId, TransferCaseException failure) {
        try {
            cases.recordCase(transferId, failure);
        } catch (RuntimeException exception) {
            log.error("Recording case {} for transfer {} failed; transfer stays RECORDED", failure.reason(), transferId, exception);
            retryLater(transferId);
        }
    }

    private void retryLater(UUID transferId) {
        try {
            cases.scheduleRetry(transferId);
        } catch (RuntimeException exception) {
            log.error("Could not schedule retry for transfer {}", transferId, exception);
        }
    }
}
