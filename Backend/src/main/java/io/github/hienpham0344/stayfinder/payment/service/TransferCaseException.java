package io.github.hienpham0344.stayfinder.payment.service;

import java.math.BigDecimal;
import java.util.UUID;

/** Thrown by Tx B to roll back and have Tx C durably record the exception/refund case. */
public class TransferCaseException extends RuntimeException {
    private final String reason;
    private final UUID paymentId;
    private final UUID bookingId;
    private final BigDecimal refundDue;

    public TransferCaseException(String reason, UUID paymentId, UUID bookingId, BigDecimal refundDue) {
        super(reason, null, false, false);
        this.reason = reason; this.paymentId = paymentId; this.bookingId = bookingId; this.refundDue = refundDue;
    }
    public String reason() { return reason; }
    public UUID paymentId() { return paymentId; }
    public UUID bookingId() { return bookingId; }
    public BigDecimal refundDue() { return refundDue; }
}
