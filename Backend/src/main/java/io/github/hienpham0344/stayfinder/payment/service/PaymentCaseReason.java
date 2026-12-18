package io.github.hienpham0344.stayfinder.payment.service;

public final class PaymentCaseReason {
    public static final String LATE_PAYMENT = "LATE_PAYMENT";
    public static final String UNDERPAID = "UNDERPAID";
    public static final String OVERPAID = "OVERPAID";
    public static final String BOOKING_CONFIRMATION_BLOCKED = "BOOKING_CONFIRMATION_BLOCKED";
    public static final String UNMATCHED = "UNMATCHED";
    public static final String DUPLICATE_PAYMENT = "DUPLICATE_PAYMENT";
    public static final String TRANSACTION_REUSED = "TRANSACTION_REUSED";
    public static final String IDENTITY_CONFLICT = "IDENTITY_CONFLICT";
    public static final String BOOKING_CANCELLED_REFUND = "BOOKING_CANCELLED_REFUND";
    private PaymentCaseReason() { }
}
