package io.github.hienpham0344.stayfinder.payment.service;

import io.github.hienpham0344.stayfinder.payment.entity.PaymentIncomingTransfer;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentTransferReconciliation;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentIncomingTransferRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentTransferReconciliationRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/** Records rolled-back Tx B outcomes and audits conflicts detected during intake. */
@Service
public class IncomingTransferCaseService {
    private final PaymentTransferReconciliationRepository projections;
    private final PaymentIncomingTransferRepository transfers;
    private final PaymentRepository payments;
    private final PaymentCaseWriter caseWriter;
    private final Clock clock;

    public IncomingTransferCaseService(PaymentTransferReconciliationRepository projections,
                                       PaymentIncomingTransferRepository transfers, PaymentRepository payments,
                                       PaymentCaseWriter caseWriter, Clock clock) {
        this.projections = projections; this.transfers = transfers; this.payments = payments;
        this.caseWriter = caseWriter; this.clock = clock;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordCase(UUID transferId, TransferCaseException failure) {
        PaymentTransferReconciliation r = projections.findForUpdate(transferId).orElseThrow();
        if (!PaymentTransferReconciliation.RECORDED.equals(r.getDisposition())) return; // already settled elsewhere
        PaymentIncomingTransfer t = transfers.findById(transferId).orElseThrow();
        caseWriter.open(t, failure.reason(), failure.paymentId(), failure.bookingId(), failure.refundDue());
        r.setDisposition(PaymentTransferReconciliation.EXCEPTION);
        if (failure.paymentId() != null && payments.existsById(failure.paymentId())) r.setMatchedPaymentId(failure.paymentId());
        r.setAttemptCount(r.getAttemptCount() + 1);
        r.setUpdatedAt(clock.instant());
        projections.save(r);
    }

    /** Commit the conflict audit with its observation, under the same lock used to apply a transfer. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordIdentityConflict(PaymentIncomingTransfer transfer, String evidenceReference) {
        PaymentTransferReconciliation r = projections.findForUpdate(transfer.getId()).orElseThrow();
        boolean pending = PaymentTransferReconciliation.RECORDED.equals(r.getDisposition());
        if (pending || !r.isIdentityConflict()) {
            r.setIdentityConflict(true);
            if (pending) {
                r.setDisposition(PaymentTransferReconciliation.EXCEPTION);
                r.setAttemptCount(r.getAttemptCount() + 1);
            }
            r.setUpdatedAt(clock.instant());
            projections.save(r);
        }
        caseWriter.recordIdentityConflict(transfer, r.getMatchedPaymentId(), evidenceReference);
    }

    /** Unexpected failure: keep RECORDED, back off exponentially (30s .. 1h) for the retry poller. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void scheduleRetry(UUID transferId) {
        PaymentTransferReconciliation r = projections.findForUpdate(transferId).orElseThrow();
        if (!PaymentTransferReconciliation.RECORDED.equals(r.getDisposition())) return;
        int attempts = r.getAttemptCount() + 1;
        Instant now = clock.instant();
        r.setAttemptCount(attempts);
        r.setNextAttemptAt(now.plus(Duration.ofSeconds(Math.min(3600L, 30L << Math.min(attempts, 7)))));
        r.setUpdatedAt(now);
        projections.save(r);
    }
}
