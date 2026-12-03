package io.github.hienpham0344.stayfinder.rewards.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** Transactional outbox row written atomically with BookingStatus.COMPLETED (see 006_reward_outbox_bigint.sql). */
@Entity @Table(name = "booking_reward_outbox") @Getter @Setter @NoArgsConstructor
public class BookingRewardOutbox {
    public enum Status { PENDING, DONE, QUARANTINED }
    @Id @Column(name = "booking_id") private UUID bookingId;
    @Column(name = "user_id", nullable = false) private UUID userId;
    @Column(name = "paid_amount", nullable = false, precision = 19, scale = 0) private BigDecimal paidAmount;
    @Column(name = "earn_vnd_per_point", nullable = false) private long earnVndPerPoint;
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 16) private Status status = Status.PENDING;
    @Column(name = "retry_count", nullable = false) private int retryCount;
    @Column(name = "next_retry_at") private Instant nextRetryAt;
    @Column(name = "claim_token") private UUID claimToken;
    @Column(name = "claim_until") private Instant claimUntil;
    @Column(name = "last_error", length = 64) private String lastError;
    @Column(name = "quarantined_at") private Instant quarantinedAt;
    @Column(name = "created_at", nullable = false) private Instant createdAt;
    @Column(name = "processed_at") private Instant processedAt;
}
