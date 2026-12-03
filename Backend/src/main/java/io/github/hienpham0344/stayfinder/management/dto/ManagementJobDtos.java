package io.github.hienpham0344.stayfinder.management.dto;

import io.github.hienpham0344.stayfinder.common.enums.BookingStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** Admin job-ops views and partner deferral / reconciliation request bodies. */
public final class ManagementJobDtos {
    private ManagementJobDtos() { }

    public record QuarantinedBookingView(UUID bookingId, UUID userId, BookingStatus status, int retryCount,
                                         String lastError, Instant quarantinedAt, Instant nextRetryAt) { }

    public record QuarantinedRewardOutboxView(UUID bookingId, UUID userId, BigDecimal paidAmount, int retryCount,
                                              String lastError, Instant quarantinedAt, Instant createdAt) { }

    public record RequeueResult(UUID bookingId, boolean requeued) { }

    public record DeferCompletionRequest(@NotNull Instant deferUntil, @NotBlank @Size(max = 500) String reason) { }

    public record DeferredCompletionView(UUID bookingId, BookingStatus status, Instant deferredUntil,
                                         Instant deferredAt, UUID deferredBy, String reason) { }

    public record ReconciliationRunRequest(Instant from, Instant to, boolean advancesWatermark) { }
}
