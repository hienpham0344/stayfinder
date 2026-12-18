package io.github.hienpham0344.stayfinder.payment.service;

import io.github.hienpham0344.stayfinder.payment.entity.PaymentAnomaly;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentCaseEvent;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentIncomingTransfer;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentAnomalyRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentCaseEventRepository;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

/** Opens an exception/refund case for a transfer inside the caller's transaction (one case per transfer). */
@Component
public class PaymentCaseWriter {
    private static final String IDENTITY_CONFLICT_DETECTED = "IDENTITY_CONFLICT_DETECTED";

    private final PaymentAnomalyRepository anomalies;
    private final PaymentCaseEventRepository events;
    private final Clock clock;

    public PaymentCaseWriter(PaymentAnomalyRepository anomalies, PaymentCaseEventRepository events, Clock clock) {
        this.anomalies = anomalies; this.events = events; this.clock = clock;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public PaymentAnomaly open(PaymentIncomingTransfer transfer, String reason, UUID paymentId, UUID bookingId,
                               BigDecimal refundDue) {
        PaymentAnomaly existing = anomalies.findByTransferId(transfer.getId()).orElse(null);
        if (existing != null) return existing;
        PaymentAnomaly a = new PaymentAnomaly();
        a.setPaymentId(paymentId);
        a.setBookingId(bookingId);
        a.setTransactionId(IncomingTransferFacts.scopedKey(transfer.getProviderScope(), transfer.getProviderTxId()));
        a.setReason(reason);
        a.setAmount(transfer.getAmount());
        a.setCreatedAt(clock.instant());
        a.setTransferId(transfer.getId());
        a.setCaseReason(reason);
        a.setCaseStatus(PaymentAnomaly.OPEN);
        a.setRefundDueAmount(refundDue);
        a = anomalies.saveAndFlush(a);
        PaymentCaseEvent e = new PaymentCaseEvent();
        e.setTransferId(transfer.getId());
        e.setAnomalyId(a.getId());
        e.setAction("CASE_OPENED");
        e.setNewStatus(PaymentAnomaly.OPEN);
        e.setPaymentId(paymentId);
        e.setCreatedAt(clock.instant());
        events.save(e);
        return a;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public PaymentAnomaly openBookingCancelledRefund(UUID bookingId, UUID paymentId, UUID transferId,
                                                     String transactionId, BigDecimal paidAmount) {
        PaymentAnomaly existing = anomalies.findByBookingIdAndPaymentIdAndCaseReason(
                bookingId, paymentId, PaymentCaseReason.BOOKING_CANCELLED_REFUND).orElse(null);
        if (existing != null) return existing;
        Instant now = clock.instant();
        PaymentAnomaly a = new PaymentAnomaly();
        a.setPaymentId(paymentId);
        a.setBookingId(bookingId);
        a.setTransferId(transferId);
        a.setTransactionId(transactionId);
        a.setReason(PaymentCaseReason.BOOKING_CANCELLED_REFUND);
        a.setCaseReason(PaymentCaseReason.BOOKING_CANCELLED_REFUND);
        a.setCaseStatus(PaymentAnomaly.OPEN);
        a.setAmount(paidAmount);
        a.setRefundDueAmount(paidAmount);
        a.setCreatedAt(now);
        a = anomalies.saveAndFlush(a);
        PaymentCaseEvent e = new PaymentCaseEvent();
        e.setTransferId(transferId);
        e.setAnomalyId(a.getId());
        e.setAction("CASE_OPENED");
        e.setNewStatus(PaymentAnomaly.OPEN);
        e.setPaymentId(paymentId);
        e.setResolutionNote("Confirmed booking cancelled prior to check-in; refund due.");
        e.setCreatedAt(now);
        events.save(e);
        return a;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void recordIdentityConflict(PaymentIncomingTransfer transfer, UUID paymentId, String evidenceReference) {
        if (events.existsByTransferIdAndActionAndEvidenceReference(transfer.getId(), IDENTITY_CONFLICT_DETECTED,
                evidenceReference)) {
            return;
        }
        PaymentAnomaly a = open(transfer, PaymentCaseReason.IDENTITY_CONFLICT, paymentId, null, null);
        PaymentCaseEvent event = new PaymentCaseEvent();
        event.setTransferId(transfer.getId());
        event.setAnomalyId(a.getId());
        event.setAction(IDENTITY_CONFLICT_DETECTED);
        event.setPaymentId(paymentId);
        event.setEvidenceReference(evidenceReference);
        event.setResolutionNote("Observation conflicts with the original transfer details.");
        event.setCreatedAt(clock.instant());
        events.save(event);
    }
}
