package io.github.hienpham0344.stayfinder.booking.entity;

import io.github.hienpham0344.stayfinder.common.enums.BookingStatus;
import io.github.hienpham0344.stayfinder.common.enums.BookingStatusConverter;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity @Table(name = "bookings") @Getter @Setter @NoArgsConstructor
public class Booking {
    @Id @GeneratedValue(strategy = GenerationType.UUID) private UUID id;
    @Column(name = "user_id", nullable = false) private UUID userId;
    @Column(name = "promotion_id") private UUID promotionId;
    @Column(name = "total_price", nullable = false, precision = 19, scale = 0) private BigDecimal totalPrice;
    @Column(nullable = false) @Convert(converter = BookingStatusConverter.class) private BookingStatus status;
    @Column(name = "created_at", nullable = false, updatable = false) private Instant createdAt;
    @Column(name = "expires_at") private Instant expiresAt;
    @Column(name = "cancellation_reason", length = 32) private String cancellationReason;
    @Column(nullable = false, precision = 19, scale = 0) private BigDecimal subtotal;
    @Column(name = "discount_amount", nullable = false, precision = 19, scale = 0) private BigDecimal discountAmount = BigDecimal.ZERO;
    @Column(name = "voucher_id") private UUID voucherId;
    @Column(name = "voucher_policy", length = 255) private String voucherPolicy;
    @Column(name = "promotion_code", length = 40) private String promotionCode;
    @Column(name = "promotion_policy", length = 255) private String promotionPolicy;
    @Column(name = "promotion_discount_amount", nullable = false, precision = 19, scale = 0) private BigDecimal promotionDiscountAmount = BigDecimal.ZERO;
    @Column(name = "reward_discount_amount", nullable = false, precision = 19, scale = 0) private BigDecimal rewardDiscountAmount = BigDecimal.ZERO;
    // Lifecycle retry/lease state is owned by native claim queries and reset by a DB trigger on status change.
    @Column(name = "lifecycle_retry_count", insertable = false, updatable = false) private Integer lifecycleRetryCount;
    @Column(name = "lifecycle_next_retry_at", insertable = false, updatable = false) private Instant lifecycleNextRetryAt;
    @Column(name = "lifecycle_last_error", length = 64, insertable = false, updatable = false) private String lifecycleLastError;
    @Column(name = "lifecycle_quarantined_at", insertable = false, updatable = false) private Instant lifecycleQuarantinedAt;
    @Column(name = "lifecycle_claim_token", insertable = false, updatable = false) private UUID lifecycleClaimToken;
    @Column(name = "lifecycle_claim_until", insertable = false, updatable = false) private Instant lifecycleClaimUntil;
    @Column(name = "completion_deferred_until") private Instant completionDeferredUntil;
    @Column(name = "completion_deferred_at") private Instant completionDeferredAt;
    @Column(name = "completion_deferred_by") private UUID completionDeferredBy;
    @Column(name = "completion_deferral_reason", length = 500) private String completionDeferralReason;
}
