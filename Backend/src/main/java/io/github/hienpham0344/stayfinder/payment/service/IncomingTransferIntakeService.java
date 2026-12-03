package io.github.hienpham0344.stayfinder.payment.service;

import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.common.exception.ErrorDiagnosticLogger;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentIncomingTransfer;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentIncomingTransferRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentTransferObservationRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentTransferReconciliationRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/** Tx A: durable intake of immutable provider facts. Commit means the webhook may be acknowledged. */
@Service
public class IncomingTransferIntakeService {
    private static final Logger log = LoggerFactory.getLogger(IncomingTransferIntakeService.class);
    private final PaymentIncomingTransferRepository transfers;
    private final PaymentTransferObservationRepository observations;
    private final PaymentTransferReconciliationRepository projections;
    private final IncomingTransferCaseService cases;
    private final Clock clock;

    public IncomingTransferIntakeService(PaymentIncomingTransferRepository transfers,
                                         PaymentTransferObservationRepository observations,
                                         PaymentTransferReconciliationRepository projections,
                                         IncomingTransferCaseService cases, Clock clock) {
        this.transfers = transfers; this.observations = observations; this.projections = projections;
        this.cases = cases; this.clock = clock;
    }

    public record IntakeResult(UUID transferId, boolean identityConflict) { }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public IntakeResult record(IncomingTransferFacts f) {
        return record(f, false);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public IntakeResult record(IncomingTransferFacts f, boolean observationOnly) {
        try {
            Instant now = clock.instant();
            transfers.insertOnce(UUID.randomUUID(), f.provider(), f.providerScope(), f.providerTxId(), f.sourceTxId(),
                    f.paymentCode(), f.referenceCode(), f.bankBrand(), f.accountNumber(), f.subAccount(), f.amount(),
                    f.occurredAt(), f.source(), f.payloadHash(), now);
            PaymentIncomingTransfer t = transfers.findByProviderAndProviderScopeAndProviderTxId(
                    f.provider(), f.providerScope(), f.providerTxId()).orElseThrow();
            boolean conflict = t.getAmount().compareTo(f.amount()) != 0
                    || !Objects.equals(t.getPaymentCode(), f.paymentCode())
                    || !Objects.equals(t.getAccountNumber(), f.accountNumber());
            observations.insertOnce(UUID.randomUUID(), t.getId(), f.provider(), f.providerScope(), f.source(),
                    f.sourceTxId(), f.payloadHash(), f.factsJson(), conflict, now);
            if (!observationOnly) {
                projections.insertRecorded(t.getId(), true, now);
                if (conflict) {
                    cases.recordIdentityConflict(t, f.source() + ":" + f.sourceTxId() + ":" + f.payloadHash());
                }
            }
            return new IntakeResult(t.getId(), conflict);
        } catch (RuntimeException exception) {
            String diagnosticId = ErrorDiagnosticLogger.log(exception);
            log.error("Incoming transfer intake failed, diagnosticId={}", diagnosticId);
            throw new BusinessException(ErrorCode.PAYMENT_INTAKE_UNAVAILABLE);
        }
    }
}
