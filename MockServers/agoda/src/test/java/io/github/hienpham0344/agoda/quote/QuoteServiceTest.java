package io.github.hienpham0344.agoda.quote;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class QuoteServiceTest {
    private final QuoteService service = new QuoteService();

    @Test
    void calculatesAgodaQuoteForSameRoomAndStayDates() {
        UUID accommodationId = UUID.fromString("11111111-1111-1111-1111-111111111111");
        UUID roomId = UUID.fromString("22222222-2222-2222-2222-222222222222");
        QuoteRequest request = new QuoteRequest(accommodationId, roomId, "Villa Azure", "Deluxe Ocean View",
                new BigDecimal("1000000"), LocalDate.of(2026, 12, 20), LocalDate.of(2026, 12, 23),
                1, 2, "VND");

        QuoteResponse quote = service.quote(request);

        assertEquals("AGODA", quote.provider());
        assertEquals(roomId, quote.roomId());
        assertEquals(3, quote.nights());
        assertTrue(quote.bookingUrl().startsWith("https://www.agoda.com/search?textToSearch=Villa+Azure"));
        assertEquals(new BigDecimal("940000"), quote.pricePerNight());
        assertEquals(new BigDecimal("3177000"), quote.totalPrice());
        assertEquals(3, quote.availableRooms());
        assertFalse(quote.refundable());
    }
}
