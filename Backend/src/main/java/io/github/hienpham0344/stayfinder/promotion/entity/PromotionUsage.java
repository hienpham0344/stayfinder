package io.github.hienpham0344.stayfinder.promotion.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import java.time.Instant;
import java.util.UUID;

@Entity @Table(name = "promotion_usage") @Getter @Setter @NoArgsConstructor
public class PromotionUsage {
    public enum Status { RESERVED, USED, RELEASED }
    @Id @GeneratedValue(strategy = GenerationType.UUID) private UUID id;
    @Column(name = "promotion_id", nullable = false, updatable = false) private UUID promotionId;
    @Column(name = "booking_id", nullable = false, unique = true, updatable = false) private UUID bookingId;
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 12) private Status status;
    @Column(name = "reserved_until", nullable = false, updatable = false) private Instant reservedUntil;
    @Column(name = "created_at", nullable = false, updatable = false) private Instant createdAt;
}
