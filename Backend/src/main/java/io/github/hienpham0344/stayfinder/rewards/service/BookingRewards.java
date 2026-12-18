package io.github.hienpham0344.stayfinder.rewards.service;

import io.github.hienpham0344.stayfinder.rewards.dto.RewardDtos.Discount;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public interface BookingRewards {
    Discount preview(UUID voucherId, UUID userId, BigDecimal subtotal);
    Discount reserve(UUID voucherId, UUID userId, UUID bookingId, BigDecimal subtotal, Instant bookingExpiresAt);
    void consume(UUID bookingId, UUID expectedVoucherId);
    void release(UUID bookingId);
    default void releaseConfirmed(UUID bookingId) {
        release(bookingId);
    }
    /** Idempotently records the reward obligation in the caller's transaction; crediting happens asynchronously. */
    void enqueueCompleted(UUID userId, UUID bookingId, BigDecimal paidAmount);
    void earnCompleted(UUID userId, UUID bookingId, BigDecimal paidAmount);
}
