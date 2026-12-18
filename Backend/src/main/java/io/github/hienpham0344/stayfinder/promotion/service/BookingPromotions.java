package io.github.hienpham0344.stayfinder.promotion.service;

import io.github.hienpham0344.stayfinder.common.exception.*;
import io.github.hienpham0344.stayfinder.promotion.dto.PromotionDtos;
import io.github.hienpham0344.stayfinder.promotion.entity.*;
import io.github.hienpham0344.stayfinder.promotion.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Locale;
import java.util.UUID;

@Service
public class BookingPromotions {
    public static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final PartnerPromotionRepository promotions;
    private final PromotionUsageRepository usages;
    private final Clock clock;
    private final int maxUsesPerUser;
    public BookingPromotions(PartnerPromotionRepository promotions, PromotionUsageRepository usages, Clock clock) {
        this(promotions, usages, clock, 1);
    }
    @org.springframework.beans.factory.annotation.Autowired
    public BookingPromotions(PartnerPromotionRepository promotions, PromotionUsageRepository usages, Clock clock,
                             @org.springframework.beans.factory.annotation.Value("${stayfinder.promotion.max-per-user:${STAYFINDER_PROMOTION_MAX_PER_USER:1}}") int maxUsesPerUser) {
        if (maxUsesPerUser < 1) throw new IllegalArgumentException("stayfinder.promotion.max-per-user must be >= 1");
        this.promotions = promotions; this.usages = usages; this.clock = clock; this.maxUsesPerUser = maxUsesPerUser;
    }

    public static String normalize(String code) {
        return code == null ? "" : code.strip().toUpperCase(Locale.ROOT);
    }
    public static BigDecimal discountAmount(BigDecimal subtotal, int percent) {
        return subtotal.multiply(BigDecimal.valueOf(percent)).divide(BigDecimal.valueOf(100), 0, RoundingMode.DOWN);
    }
    @Transactional(readOnly = true)
    public PromotionDtos.Discount preview(UUID accommodationId, String code, BigDecimal subtotal) {
        return preview(accommodationId, code, null, subtotal);
    }
    @Transactional(readOnly = true)
    public PromotionDtos.Discount preview(UUID accommodationId, String code, UUID userId, BigDecimal subtotal) {
        if (normalize(code).isEmpty()) return PromotionDtos.Discount.none();
        PartnerPromotion promotion = promotions.findByAccommodationIdAndCode(accommodationId, normalize(code))
                .orElseThrow(BookingPromotions::unavailable);
        return validate(promotion, userId, subtotal);
    }
    @Transactional
    public PromotionDtos.Discount reserve(UUID accommodationId, String code, UUID bookingId, BigDecimal subtotal, Instant expiresAt) {
        return reserve(accommodationId, code, null, bookingId, subtotal, expiresAt);
    }
    @Transactional
    public PromotionDtos.Discount reserve(UUID accommodationId, String code, UUID userId, UUID bookingId, BigDecimal subtotal, Instant expiresAt) {
        if (normalize(code).isEmpty()) return PromotionDtos.Discount.none();
        // All quota operations lock this row after the booking/room locks. Status changes never lock bookings.
        PartnerPromotion promotion = promotions.lockByCode(accommodationId, normalize(code)).orElseThrow(BookingPromotions::unavailable);
        PromotionDtos.Discount discount = validate(promotion, userId, subtotal);
        if (!expiresAt.isAfter(clock.instant())) throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        PromotionUsage usage = new PromotionUsage();
        usage.setPromotionId(promotion.getId()); usage.setBookingId(bookingId);
        usage.setStatus(PromotionUsage.Status.RESERVED); usage.setReservedUntil(expiresAt); usage.setCreatedAt(clock.instant());
        usages.saveAndFlush(usage);
        return discount;
    }
    @Transactional
    public void consume(UUID bookingId, UUID promotionId) {
        if (promotionId == null) return;
        promotions.lockById(promotionId).orElseThrow(() -> new BusinessException(ErrorCode.BOOKING_INVALID_STATE));
        PromotionUsage usage = usages.findByBookingId(bookingId).filter(u -> promotionId.equals(u.getPromotionId()))
                .orElseThrow(() -> new BusinessException(ErrorCode.BOOKING_INVALID_STATE));
        if (usage.getStatus() == PromotionUsage.Status.USED) return;
        if (usage.getStatus() != PromotionUsage.Status.RESERVED || !usage.getReservedUntil().isAfter(clock.instant())) {
            throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        }
        usage.setStatus(PromotionUsage.Status.USED); usages.save(usage);
    }
    @Transactional
    public void release(UUID bookingId, UUID promotionId) {
        if (promotionId == null) return;
        promotions.lockById(promotionId).orElseThrow(() -> new BusinessException(ErrorCode.BOOKING_INVALID_STATE));
        usages.findByBookingId(bookingId).filter(u -> promotionId.equals(u.getPromotionId()))
                .filter(u -> u.getStatus() == PromotionUsage.Status.RESERVED)
                .ifPresent(u -> {
                    u.setStatus(PromotionUsage.Status.RELEASED); usages.save(u);
                });
    }
    @Transactional
    public void releaseConfirmed(UUID bookingId, UUID promotionId) {
        if (promotionId == null) return;
        promotions.lockById(promotionId).orElseThrow(() -> new BusinessException(ErrorCode.BOOKING_INVALID_STATE));
        usages.findByBookingId(bookingId).filter(u -> promotionId.equals(u.getPromotionId()))
                .filter(u -> u.getStatus() == PromotionUsage.Status.RESERVED || u.getStatus() == PromotionUsage.Status.USED)
                .ifPresent(u -> {
                    u.setStatus(PromotionUsage.Status.RELEASED); usages.save(u);
                });
    }
    private PromotionDtos.Discount validate(PartnerPromotion promotion, UUID userId, BigDecimal subtotal) {
        Instant now = clock.instant();
        if (userId != null && usages.countActiveForUser(userId, promotion.getId(), now) >= maxUsesPerUser) {
            throw unavailable();
        }
        long used = usages.countByPromotionIdAndStatus(promotion.getId(), PromotionUsage.Status.USED);
        long reserved = usages.countReserved(promotion.getId(), now);
        if (!promotion.isActive() || promotion.getValidUntil().isBefore(LocalDate.ofInstant(now, ZONE))
                || subtotal.compareTo(promotion.getMinSpend()) < 0 || used + reserved >= promotion.getUsageLimit()) throw unavailable();
        String policy = "PERCENT=" + promotion.getDiscountPercent() + ";minSpend=" + promotion.getMinSpend().toPlainString()
                + ";validUntil=" + promotion.getValidUntil();
        return new PromotionDtos.Discount(promotion.getId(), promotion.getCode(), discountAmount(subtotal, promotion.getDiscountPercent()), policy);
    }
    private static BusinessException unavailable() { return new BusinessException(ErrorCode.PROMOTION_NOT_AVAILABLE); }
}
