package io.github.hienpham0344.stayfinder.payment.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import java.util.UUID;

/** Admin commands; requestId makes each command idempotent (same id + same payload replays, different payload = 409). */
public final class PaymentCaseCommands {
    private PaymentCaseCommands() { }

    public enum CaseAction { DISMISS, RESOLVE_MANUAL, LINK_DUPLICATE }

    public record CaseActionCommand(@NotNull UUID requestId, @PositiveOrZero long expectedVersion,
                                    @NotNull CaseAction action, @NotBlank @Size(max = 1000) String note,
                                    @Size(max = 255) String evidenceReference, UUID relatedTransferId) { }

    public record CreateRefundCommand(@NotNull UUID requestId, @PositiveOrZero long expectedVersion,
                                      @NotBlank @Size(max = 1000) String note,
                                      @Size(max = 255) String evidenceReference) { }

    public record CompleteRefundCommand(@NotNull UUID requestId, @PositiveOrZero long expectedVersion,
                                        @NotBlank @Size(max = 128) String refundReference,
                                        @NotBlank @Size(max = 1000) String note,
                                        @Size(max = 255) String evidenceReference) { }
}
