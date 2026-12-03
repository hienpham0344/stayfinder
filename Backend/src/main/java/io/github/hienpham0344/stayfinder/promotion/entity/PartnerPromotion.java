package io.github.hienpham0344.stayfinder.promotion.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity @Table(name = "partner_promotions") @Getter @Setter @NoArgsConstructor
public class PartnerPromotion {
    @Id @GeneratedValue(strategy = GenerationType.UUID) private UUID id;
    @Column(name = "accommodation_id", nullable = false, updatable = false) private UUID accommodationId;
    @Column(nullable = false, length = 40, updatable = false) private String code;
    @Column(nullable = false, length = 160, updatable = false) private String title;
    @Column(name = "discount_percent", nullable = false, updatable = false) private int discountPercent;
    @Column(name = "min_spend", nullable = false, precision = 19, scale = 0, updatable = false) private BigDecimal minSpend;
    @Column(name = "usage_limit", nullable = false, updatable = false) private int usageLimit;
    @Column(name = "valid_until", nullable = false, updatable = false) private LocalDate validUntil;
    @Column(nullable = false) private boolean active = true;
    @Version private long version;
    @Column(name = "created_at", nullable = false, updatable = false) private Instant createdAt;
}
