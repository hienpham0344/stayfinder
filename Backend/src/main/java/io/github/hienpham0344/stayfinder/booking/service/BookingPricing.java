package io.github.hienpham0344.stayfinder.booking.service;

import io.github.hienpham0344.stayfinder.booking.dto.BookingQuoteResponse;
import io.github.hienpham0344.stayfinder.common.exception.*;
import io.github.hienpham0344.stayfinder.promotion.dto.PromotionDtos;
import io.github.hienpham0344.stayfinder.rewards.dto.RewardDtos;
import java.math.BigDecimal;

public final class BookingPricing {
    private BookingPricing() {}
    public static BookingQuoteResponse calculate(BigDecimal subtotal, PromotionDtos.Discount promotion, RewardDtos.Discount reward) {
        BigDecimal discount = promotion.amount().add(reward.amount());
        BigDecimal total = subtotal.subtract(discount);
        if (total.signum() <= 0) throw new BusinessException(ErrorCode.DISCOUNT_EXCEEDS_TOTAL);
        return new BookingQuoteResponse(subtotal, promotion.amount(), reward.amount(), discount, total,
                promotion.promotionId(), promotion.code(), reward.voucherId());
    }
}
