package io.github.hienpham0344.stayfinder.promotion.repository;

import io.github.hienpham0344.stayfinder.promotion.entity.PromotionUsage;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PromotionUsageRepository extends JpaRepository<PromotionUsage, UUID> {
    Optional<PromotionUsage> findByBookingId(UUID bookingId);
    long countByPromotionIdAndStatus(UUID promotionId, PromotionUsage.Status status);
    @Query("select count(u) from PromotionUsage u where u.promotionId = :promotionId and u.status = 'RESERVED' and u.reservedUntil > :now")
    long countReserved(@Param("promotionId") UUID promotionId, @Param("now") Instant now);

    @Query("select count(u) from PromotionUsage u, io.github.hienpham0344.stayfinder.booking.entity.Booking b "
            + "where b.id = u.bookingId and b.userId = :userId and u.promotionId = :promotionId "
            + "and b.status <> io.github.hienpham0344.stayfinder.common.enums.BookingStatus.CANCELLED "
            + "and (u.status = io.github.hienpham0344.stayfinder.promotion.entity.PromotionUsage$Status.USED "
            + "or (u.status = io.github.hienpham0344.stayfinder.promotion.entity.PromotionUsage$Status.RESERVED and u.reservedUntil > :now))")
    long countActiveForUser(@Param("userId") UUID userId, @Param("promotionId") UUID promotionId, @Param("now") Instant now);

    @Query("select u.promotionId as promotionId, "
            + "sum(case when u.status = io.github.hienpham0344.stayfinder.promotion.entity.PromotionUsage$Status.USED then 1 else 0 end) as usedCount, "
            + "sum(case when u.status = io.github.hienpham0344.stayfinder.promotion.entity.PromotionUsage$Status.RESERVED and u.reservedUntil > :now then 1 else 0 end) as reservedCount "
            + "from PromotionUsage u where u.promotionId in :promotionIds group by u.promotionId")
    List<UsageSummary> summarizeByPromotionIds(@Param("promotionIds") Collection<UUID> promotionIds, @Param("now") Instant now);

    interface UsageSummary {
        UUID getPromotionId();
        Long getUsedCount();
        Long getReservedCount();
    }
}
