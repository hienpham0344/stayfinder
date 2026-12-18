package io.github.hienpham0344.booking.quote;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class QuoteServiceTest {
    private final QuoteService service = new QuoteService();

    @Test
    void producesDeterministicQuotesAndExactTotalArithmetic() {
        UUID accommodationId = UUID.fromString("11111111-1111-1111-1111-111111111111");
        UUID roomId = UUID.fromString("22222222-2222-2222-2222-222222222222");
        QuoteRequest request = new QuoteRequest(accommodationId, roomId, "Đà Nẵng Villa Azure", "Deluxe Ocean View",
                new BigDecimal("1000000"), LocalDate.of(2026, 12, 20), LocalDate.of(2026, 12, 23),
                1, 2, "VND");

        QuoteResponse first = service.quote(request);
        QuoteResponse second = service.quote(request);

        assertEquals(first, second);
        assertEquals("BOOKING", first.provider());
        assertEquals(roomId, first.roomId());
        assertEquals(3, first.nights());
        assertEquals(
                first.pricePerNight().multiply(BigDecimal.valueOf(first.nights())).add(first.taxesAndFees()),
                first.totalPrice());
        assertTrue(first.availableRooms() >= 1 && first.availableRooms() <= 6);
        assertTrue(first.bookingUrl().startsWith("https://www.booking.com/hotel/vn/da-nang-villa-azure-"));
        assertTrue(first.bookingUrl().contains("room=deluxe-ocean-view-"));
    }

    @Test
    void avoidsExternalIdCollisionsForSharedPrefixSeedUuids() {
        UUID acc1 = UUID.fromString("de000000-0000-0000-0000-000000000001");
        UUID acc2 = UUID.fromString("de000000-0000-0000-0000-000000000002");
        UUID room1 = UUID.fromString("de000000-0000-0000-0000-000000000101");
        UUID room2 = UUID.fromString("de000000-0000-0000-0000-000000000102");

        QuoteResponse q1 = service.quote(new QuoteRequest(acc1, room1, "Stay One", "Room 101",
                new BigDecimal("1200000"), LocalDate.of(2027, 1, 10), LocalDate.of(2027, 1, 12), 1, 2, "VND"));
        QuoteResponse q2 = service.quote(new QuoteRequest(acc2, room2, "Stay One", "Room 101",
                new BigDecimal("1200000"), LocalDate.of(2027, 1, 10), LocalDate.of(2027, 1, 12), 1, 2, "VND"));

        assertNotEquals("BKG-H-DE000000", q1.providerHotelId());
        assertNotEquals("BKG-R-DE000000", q1.providerRoomId());
        assertNotEquals(q1.providerHotelId(), q2.providerHotelId());
        assertNotEquals(q1.providerRoomId(), q2.providerRoomId());
        assertNotEquals(q1.bookingUrl(), q2.bookingUrl());
    }

    @Test
    void modelsBalancedMarketVarianceWhereBookingSometimesBeatsAndSometimesTrailsReferencePrice() {
        UUID accommodationId = UUID.fromString("de000000-0000-0000-0000-000000000001");
        UUID roomId = UUID.fromString("de000000-0000-0000-0000-000000000101");
        BigDecimal referenceNightly = new BigDecimal("1500000");

        int cheaperCount = 0;
        int pricierCount = 0;
        Set<Boolean> refundPolicies = new HashSet<>();
        Set<Integer> availabilities = new HashSet<>();

        LocalDate baseDate = LocalDate.of(2027, 2, 1);
        for (int i = 0; i < 40; i++) {
            LocalDate checkIn = baseDate.plusDays(i);
            LocalDate checkOut = checkIn.plusDays(2);
            QuoteResponse quote = service.quote(new QuoteRequest(
                    accommodationId, roomId, "Hoi An Riverside", "Garden Suite",
                    referenceNightly, checkIn, checkOut, 1, 2, "VND"));
            BigDecimal referenceTotal = referenceNightly.multiply(BigDecimal.valueOf(2));
            assertEquals(
                    quote.pricePerNight().multiply(BigDecimal.valueOf(2)).add(quote.taxesAndFees()),
                    quote.totalPrice());
            if (quote.totalPrice().compareTo(referenceTotal) < 0) {
                cheaperCount++;
            } else if (quote.totalPrice().compareTo(referenceTotal) > 0) {
                pricierCount++;
            }
            refundPolicies.add(quote.refundable());
            availabilities.add(quote.availableRooms());
            assertTrue(quote.availableRooms() >= 1 && quote.availableRooms() <= 6);
        }

        assertTrue(cheaperCount > 0, "Expected Booking.com total < reference * nights on some dates");
        assertTrue(pricierCount > 0, "Expected Booking.com total > reference * nights on some dates");
        assertEquals(Set.of(Boolean.TRUE, Boolean.FALSE), refundPolicies);
        assertTrue(availabilities.size() >= 3);
    }
}
