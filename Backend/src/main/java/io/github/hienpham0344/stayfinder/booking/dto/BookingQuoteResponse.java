package io.github.hienpham0344.stayfinder.booking.dto;

import java.math.BigDecimal;
import java.util.UUID;

public record BookingQuoteResponse(BigDecimal subtotal, BigDecimal promotionDiscountAmount,
        BigDecimal rewardDiscountAmount, BigDecimal discountAmount, BigDecimal totalPrice,
        UUID promotionId, String promotionCode, UUID voucherId) {}
