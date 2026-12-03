package io.github.hienpham0344.stayfinder.promotion.repository;

import io.github.hienpham0344.stayfinder.promotion.entity.PromotionUsage;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface PromotionUsageRepository extends JpaRepository<PromotionUsage, UUID> {
    Optional<PromotionUsage> findByBookingId(UUID bookingId);
    long countByPromotionIdAndStatus(UUID promotionId, PromotionUsage.Status status);
    @Query("select count(u) from PromotionUsage u where u.promotionId = :promotionId and u.status = 'RESERVED' and u.reservedUntil > :now")
    long countReserved(@Param("promotionId") UUID promotionId, @Param("now") Instant now);
}
