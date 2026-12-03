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
import java.util.UUID;

/** Opens an exception/refund case for a transfer inside the caller's transaction (one case per transfer). */
@Component
public class PaymentCaseWriter {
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
}
