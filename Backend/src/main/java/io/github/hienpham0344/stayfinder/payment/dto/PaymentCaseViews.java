package io.github.hienpham0344.stayfinder.payment.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Read models for the admin payment exception/refund workflow. */
public final class PaymentCaseViews {
    private PaymentCaseViews() { }

    public record CaseView(UUID id, UUID transferId, UUID paymentId, UUID bookingId, String transactionId,
                           String caseReason, String caseStatus, BigDecimal amount, BigDecimal refundDueAmount,
                           long version, Instant createdAt) { }

    public record TransferView(UUID id, String provider, String providerScope, String providerTxId, String paymentCode,
                               String referenceCode, BigDecimal amount, Instant occurredAt, String source, Instant createdAt,
                               String disposition, boolean identityConflict, UUID matchedPaymentId, BigDecimal appliedAmount,
                               UUID duplicateOf, int attemptCount) { }

    public record RefundView(UUID id, UUID anomalyId, BigDecimal amount, String status, UUID requestedBy,
                             String refundReference, Instant settledAt, long version, Instant createdAt, Instant updatedAt) { }

    public record EventView(UUID id, UUID transferId, UUID anomalyId, UUID refundId, UUID actorId, String action,
                            String previousStatus, String newStatus, String resolutionNote, String evidenceReference,
                            UUID relatedTransferId, UUID paymentId, String refundReference, Instant createdAt) { }

    public record CaseDetail(CaseView caseView, TransferView transfer, RefundView refund, List<EventView> events) { }

    public record RunView(UUID id, String providerScope, String status, Instant windowFrom, Instant windowTo,
                          boolean advancesWatermark, Long runFence, int seenCount, String lastErrorCode,
                          Instant createdAt, Instant finishedAt) { }

    public record ReconciliationState(String providerScope, String mode, boolean enabled, Instant watermarkAt,
                                      Instant leaseUntil, long fence, int failureCount, Instant nextAttemptAt) { }
}
