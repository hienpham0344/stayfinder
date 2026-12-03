package io.github.hienpham0344.stayfinder.booking;

import io.github.hienpham0344.stayfinder.booking.service.BookingPricing;
import io.github.hienpham0344.stayfinder.common.exception.*;
import io.github.hienpham0344.stayfinder.promotion.dto.PromotionDtos;
import io.github.hienpham0344.stayfinder.promotion.service.BookingPromotions;
import io.github.hienpham0344.stayfinder.rewards.dto.RewardDtos;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

class BookingPricingTest {
    @Test void percentageRoundsDownBeforeStackingTheFixedVoucher() {
        BigDecimal subtotal = new BigDecimal("1000003");
        BigDecimal percent = BookingPromotions.discountAmount(subtotal, 20);
        assertEquals(new BigDecimal("200000"), percent);
        var price = BookingPricing.calculate(subtotal, new PromotionDtos.Discount(UUID.randomUUID(), "SAVE20", percent, "snapshot"),
                new RewardDtos.Discount(UUID.randomUUID(), new BigDecimal("100000"), "reward"));
        assertEquals(new BigDecimal("700003"), price.totalPrice());
        assertEquals(new BigDecimal("300000"), price.discountAmount());
    }
    @Test void zeroOrNegativePayableIsRejectedWithoutClampingEitherDiscount() {
        for (String reward : new String[]{"20", "21"}) {
            BusinessException failure = assertThrows(BusinessException.class, () -> BookingPricing.calculate(new BigDecimal("100"),
                    new PromotionDtos.Discount(UUID.randomUUID(), "SAVE80", new BigDecimal("80"), "snapshot"),
                    new RewardDtos.Discount(UUID.randomUUID(), new BigDecimal(reward), "reward")));
            assertEquals(ErrorCode.DISCOUNT_EXCEEDS_TOTAL, failure.getErrorCode());
        }
    }
}
