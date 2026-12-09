package io.github.hienpham0344.stayfinder.pricecomparison;

import io.github.hienpham0344.stayfinder.accommodation.dto.AccommodationDetailResponse;
import io.github.hienpham0344.stayfinder.accommodation.dto.AccommodationResponse;
import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationService;
import io.github.hienpham0344.stayfinder.common.enums.AccommodationStatus;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceComparisonResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceProvider;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.service.PriceComparisonService;
import io.github.hienpham0344.stayfinder.pricecomparison.service.PriceProviderGateway;
import io.github.hienpham0344.stayfinder.room.dto.RoomResponse;
import io.github.hienpham0344.stayfinder.room.service.RoomService;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class PriceComparisonServiceTest {
    private final UUID accommodationId = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private final UUID roomId = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private final LocalDate checkIn = LocalDate.of(2027, 1, 10);
    private final LocalDate checkOut = LocalDate.of(2027, 1, 13);

    @Test
    void comparesOnlyMatchingRoomAndMarksLowestTotal() {
        AccommodationService accommodations = mock(AccommodationService.class);
        RoomService rooms = mock(RoomService.class);
        PriceProviderGateway gateway = mock(PriceProviderGateway.class);
        when(accommodations.get(accommodationId)).thenReturn(detail());
        when(rooms.listAvailable(eq(accommodationId), eq(checkIn), eq(checkOut), eq(2), eq(0), eq(100), any()))
                .thenReturn(new PageImpl<>(List.of(room())));
        when(gateway.fetch(eq(PriceProvider.BOOKING), any())).thenReturn(Optional.of(provider(
                "BOOKING", new BigDecimal("980000"), new BigDecimal("402800"), new BigDecimal("3342800"))));
        when(gateway.fetch(eq(PriceProvider.AGODA), any())).thenReturn(Optional.of(provider(
                "AGODA", new BigDecimal("900000"), new BigDecimal("100000"), new BigDecimal("2800000"))));

        PriceComparisonResponse result = new PriceComparisonService(accommodations, rooms, gateway)
                .compare(accommodationId, roomId, checkIn, checkOut, 1, 2);

        assertEquals(roomId, result.roomId());
        assertEquals(3, result.nights());
        assertEquals(PriceProvider.AGODA, result.quotes().getFirst().provider());
        assertTrue(result.quotes().getFirst().bestValue());
        assertEquals(new BigDecimal("3000000"), result.quotes().get(1).totalPrice());
        assertFalse(result.quotes().get(1).bestValue());
    }

    @Test
    void keepsComparisonUsableWhenOneProviderIsDown() {
        AccommodationService accommodations = mock(AccommodationService.class);
        RoomService rooms = mock(RoomService.class);
        PriceProviderGateway gateway = mock(PriceProviderGateway.class);
        when(accommodations.get(accommodationId)).thenReturn(detail());
        when(rooms.listAvailable(eq(accommodationId), eq(checkIn), eq(checkOut), eq(2), eq(0), eq(100), any()))
                .thenReturn(new PageImpl<>(List.of(room())));
        when(gateway.fetch(eq(PriceProvider.BOOKING), any())).thenReturn(Optional.empty());
        when(gateway.fetch(eq(PriceProvider.AGODA), any())).thenReturn(Optional.of(provider(
                "AGODA", new BigDecimal("940000"), new BigDecimal("357000"), new BigDecimal("3177000"))));

        PriceComparisonResponse result = new PriceComparisonService(accommodations, rooms, gateway)
                .compare(accommodationId, roomId, checkIn, checkOut, 1, 2);

        assertEquals("AVAILABLE", result.quotes().getFirst().status());
        assertTrue(result.quotes().stream().anyMatch(quote -> quote.provider() == PriceProvider.BOOKING
                && "UNAVAILABLE".equals(quote.status())));
    }

    private AccommodationDetailResponse detail() {
        AccommodationResponse accommodation = new AccommodationResponse(accommodationId, "Villa Azure", "Đà Nẵng",
                null, null, "Biệt thự biển", new BigDecimal("1000000"), AccommodationStatus.ACTIVE, null);
        return new AccommodationDetailResponse(accommodation, List.of(), List.of());
    }

    private RoomResponse room() {
        return new RoomResponse(roomId, accommodationId, null, "Deluxe Ocean View", new BigDecimal("1000000"),
                "Phòng hướng biển", io.github.hienpham0344.stayfinder.common.enums.RoomStatus.AVAILABLE, 2);
    }

    private ProviderQuoteResponse provider(String provider, BigDecimal perNight, BigDecimal fees, BigDecimal total) {
        return new ProviderQuoteResponse(provider, provider + "-HOTEL", provider + "-ROOM", accommodationId, roomId,
                "Villa Azure", "Deluxe Ocean View", checkIn, checkOut, 1, 2, 3, perNight, fees, total,
                "VND", 3, true, "https://mock.local/quote");
    }
}
