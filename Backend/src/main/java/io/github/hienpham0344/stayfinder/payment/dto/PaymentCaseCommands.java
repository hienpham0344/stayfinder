package io.github.hienpham0344.stayfinder.payment.dto;

import java.util.UUID;

/** Admin commands; requestId makes each command idempotent (same id + same payload replays, different payload = 409). */
public final class PaymentCaseCommands {
    private PaymentCaseCommands() { }

    public enum CaseAction { DISMISS, RESOLVE_MANUAL, LINK_DUPLICATE }

    public record CaseActionCommand(UUID requestId, long expectedVersion, CaseAction action, String note,
                                    String evidenceReference, UUID relatedTransferId) { }

    public record CreateRefundCommand(UUID requestId, long expectedVersion, String note, String evidenceReference) { }

    public record CompleteRefundCommand(UUID requestId, long expectedVersion, String refundReference, String note,
                                        String evidenceReference) { }
}
