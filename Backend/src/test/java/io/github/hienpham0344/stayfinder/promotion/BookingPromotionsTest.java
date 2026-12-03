package io.github.hienpham0344.stayfinder.promotion;

import io.github.hienpham0344.stayfinder.common.exception.*;
import io.github.hienpham0344.stayfinder.promotion.entity.*;
import io.github.hienpham0344.stayfinder.promotion.repository.*;
import io.github.hienpham0344.stayfinder.promotion.service.BookingPromotions;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class BookingPromotionsTest {
    private final PartnerPromotionRepository promotions = mock(PartnerPromotionRepository.class);
    private final PromotionUsageRepository usages = mock(PromotionUsageRepository.class);
    private final UUID stay = UUID.randomUUID();
    private PartnerPromotion promotion() {
        PartnerPromotion p = new PartnerPromotion(); p.setId(UUID.randomUUID()); p.setAccommodationId(stay);
        p.setCode("SAVE20"); p.setDiscountPercent(20); p.setMinSpend(new BigDecimal("900000"));
        p.setUsageLimit(1); p.setValidUntil(LocalDate.of(2027, 1, 1));
        when(promotions.findByAccommodationIdAndCode(stay, "SAVE20")).thenReturn(Optional.of(p));
        when(promotions.lockById(p.getId())).thenReturn(Optional.of(p));
        return p;
    }
    private BookingPromotions service(String now) {
        return new BookingPromotions(promotions, usages, Clock.fixed(Instant.parse(now), ZoneOffset.UTC));
    }
    @Test void validityIncludesTheWholeVietnameseDateAndPreviewNeverReserves() {
        promotion();
        var quote = service("2027-01-01T16:59:59Z").preview(stay, " save20 ", new BigDecimal("1000000"));
        assertEquals(new BigDecimal("200000"), quote.amount());
        assertThrows(BusinessException.class, () -> service("2027-01-01T17:00:00Z").preview(stay, "SAVE20", new BigDecimal("1000000")));
        verify(usages, never()).save(any()); verify(usages, never()).saveAndFlush(any());
        verify(promotions, never()).lockByCode(any(), any());
    }
    @Test void activeReservationsConsumeQuotaButExpiredOnesAreExcludedByTheQuery() {
        PartnerPromotion p = promotion(); Instant now = Instant.parse("2027-01-01T00:00:00Z");
        when(usages.countReserved(p.getId(), now)).thenReturn(1L);
        assertThrows(BusinessException.class, () -> service(now.toString()).preview(stay, "SAVE20", new BigDecimal("1000000")));
        when(usages.countReserved(p.getId(), now)).thenReturn(0L);
        assertEquals(p.getId(), service(now.toString()).preview(stay, "SAVE20", new BigDecimal("1000000")).promotionId());
    }
    @Test void reservedOfferIsHonoredAfterItIsDisabledAndConsumeIsIdempotent() {
        PartnerPromotion p = promotion(); p.setActive(false);
        UUID booking = UUID.randomUUID(); PromotionUsage usage = new PromotionUsage();
        usage.setBookingId(booking); usage.setPromotionId(p.getId()); usage.setStatus(PromotionUsage.Status.RESERVED);
        usage.setReservedUntil(Instant.parse("2027-01-02T00:15:00Z"));
        when(usages.findByBookingId(booking)).thenReturn(Optional.of(usage));
        BookingPromotions service = service("2027-01-02T00:00:00Z");
        service.consume(booking, p.getId()); service.consume(booking, p.getId());
        assertEquals(PromotionUsage.Status.USED, usage.getStatus()); verify(usages, times(1)).save(usage);
        service.release(booking, p.getId()); assertEquals(PromotionUsage.Status.USED, usage.getStatus());
    }
    @Test void expiredReservationCannotBeConsumedAndReleaseIsIdempotent() {
        PartnerPromotion p = promotion(); UUID booking = UUID.randomUUID(); PromotionUsage usage = new PromotionUsage();
        usage.setBookingId(booking); usage.setPromotionId(p.getId()); usage.setStatus(PromotionUsage.Status.RESERVED);
        usage.setReservedUntil(Instant.parse("2027-01-01T00:00:00Z"));
        when(usages.findByBookingId(booking)).thenReturn(Optional.of(usage));
        BookingPromotions service = service("2027-01-01T00:00:00Z");
        assertThrows(BusinessException.class, () -> service.consume(booking, p.getId()));
        service.release(booking, p.getId()); service.release(booking, p.getId());
        assertEquals(PromotionUsage.Status.RELEASED, usage.getStatus()); verify(usages, times(1)).save(usage);
    }
}
