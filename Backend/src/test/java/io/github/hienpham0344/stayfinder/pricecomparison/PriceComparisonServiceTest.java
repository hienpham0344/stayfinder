package io.github.hienpham0344.stayfinder.pricecomparison;

import io.github.hienpham0344.stayfinder.common.enums.RoomStatus;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceComparisonResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceProvider;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceQuoteResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.service.PriceComparisonService;
import io.github.hienpham0344.stayfinder.pricecomparison.service.PriceProviderGateway;
import io.github.hienpham0344.stayfinder.pricecomparison.service.PriceProviderGateway.Result;
import io.github.hienpham0344.stayfinder.room.dto.RoomResponse;
import io.github.hienpham0344.stayfinder.room.service.RoomService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

class PriceComparisonServiceTest {
    private static final UUID ACCOMMODATION_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID ROOM_ID = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private static final LocalDate CHECK_IN = LocalDate.of(2027, 1, 10);
    private static final LocalDate CHECK_OUT = CHECK_IN.plusDays(3);
    private static final BigDecimal DIRECT_TOTAL = new BigDecimal("3000000");

    private final RoomService rooms = mock(RoomService.class);
    private final PriceProviderGateway gateway = mock(PriceProviderGateway.class);
    private final PriceComparisonService service = new PriceComparisonService(rooms, gateway);

    @Test
    void comparesRequestedRoomAndMarksEveryAvailableQuoteTiedForBestPrice() {
        BigDecimal directNightly = new BigDecimal("1000000");
        when(gateway.fetch(eq(PriceProvider.BOOKING), any())).thenReturn(Result.success(
                quote(3, directNightly, BigDecimal.ZERO, DIRECT_TOTAL.setScale(2), true, 3)));
        when(gateway.fetch(eq(PriceProvider.AGODA), any())).thenReturn(Result.success(
                quote(3, directNightly, BigDecimal.ONE, DIRECT_TOTAL.add(BigDecimal.ONE), null, 3)));

        PriceComparisonResponse result = compare();

        assertEquals(ROOM_ID, result.roomId());
        assertEquals("Villa Azure", result.accommodationName());
        assertEquals(3, result.nights());
        assertEquals(List.of(PriceProvider.STAYFINDER, PriceProvider.BOOKING, PriceProvider.AGODA),
                result.quotes().stream().map(PriceQuoteResponse::provider).toList());
        assertEquals(List.of("AVAILABLE", "AVAILABLE", "AVAILABLE"),
                result.quotes().stream().map(PriceQuoteResponse::status).toList());
        assertEquals(List.of(true, true, false), result.quotes().stream().map(PriceQuoteResponse::bestValue).toList());
        assertEquals(DIRECT_TOTAL, result.quotes().getFirst().totalPrice());
        verify(rooms).getAvailableRoom(ACCOMMODATION_ID, ROOM_ID, CHECK_IN, CHECK_OUT, 2);
        verifyNoMoreInteractions(rooms);
    }

    @Test
    void callsBothProvidersConcurrentlyAndKeepsTheirOrder() {
        CountDownLatch started = new CountDownLatch(2);
        when(gateway.fetch(any(), any())).thenAnswer(invocation -> {
            started.countDown();
            assertTrue(started.await(3, TimeUnit.SECONDS), "Both providers must start before either one finishes");
            if (invocation.getArgument(0) == PriceProvider.BOOKING) {
                return Result.success(quote(3, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.valueOf(3), true, 1));
            }
            return Result.success(quote(3, BigDecimal.valueOf(3), BigDecimal.ONE, BigDecimal.TEN, true, 1));
        });

        List<PriceQuoteResponse> quotes = compare().quotes();

        assertEquals(List.of(PriceProvider.STAYFINDER, PriceProvider.BOOKING, PriceProvider.AGODA),
                quotes.stream().map(PriceQuoteResponse::provider).toList());
        assertEquals(List.of("AVAILABLE", "AVAILABLE", "AVAILABLE"),
                quotes.stream().map(PriceQuoteResponse::status).toList());
        assertEquals(List.of(false, true, false), quotes.stream().map(PriceQuoteResponse::bestValue).toList());
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 2})
    void rejectsRoomCountsOtherThanOne(int roomsRequested) {
        BusinessException exception = assertThrows(BusinessException.class,
                () -> service.compare(ACCOMMODATION_ID, ROOM_ID, CHECK_IN, CHECK_OUT, roomsRequested, 2));

        assertEquals(ErrorCode.VALIDATION_ERROR, exception.getErrorCode());
        verifyNoInteractions(rooms, gateway);
    }

    @Test
    void distinguishesTimeoutsAndUnexpectedGatewayFailures() {
        when(gateway.fetch(eq(PriceProvider.BOOKING), any())).thenReturn(Result.TIMEOUT);
        when(gateway.fetch(eq(PriceProvider.AGODA), any())).thenThrow(new IllegalStateException("Provider failed"));

        List<PriceQuoteResponse> quotes = compare().quotes();

        assertEquals(List.of("AVAILABLE", "TIMEOUT", "PROVIDER_ERROR"),
                quotes.stream().map(PriceQuoteResponse::status).toList());
        assertEquals(List.of(true, false, false), quotes.stream().map(PriceQuoteResponse::bestValue).toList());
    }

    @Test
    void acceptsCleanUnavailabilityBeforeCheckingPrices() {
        when(gateway.fetch(eq(PriceProvider.BOOKING), any())).thenReturn(Result.success(
                quote(null, null, null, null, false, null)));
        when(gateway.fetch(eq(PriceProvider.AGODA), any())).thenReturn(Result.success(
                quote(3, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null, 0)));

        List<PriceQuoteResponse> quotes = compare().quotes();

        assertEquals(List.of("AVAILABLE", "UNAVAILABLE", "UNAVAILABLE"),
                quotes.stream().map(PriceQuoteResponse::status).toList());
        assertEquals(List.of(true, false, false), quotes.stream().map(PriceQuoteResponse::bestValue).toList());
    }

    @Test
    void rejectsMismatchedIdentityEvenWhenProviderReportsUnavailability() {
        when(gateway.fetch(eq(PriceProvider.BOOKING), any())).thenReturn(Result.success(
                providerQuote(null, "VND", 3, null, null, null, false, 0)));
        when(gateway.fetch(eq(PriceProvider.AGODA), any())).thenReturn(Result.success(
                providerQuote(ROOM_ID, "USD", 3, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ONE, true, 1)));

        List<PriceQuoteResponse> quotes = compare().quotes();

        assertEquals(List.of("AVAILABLE", "PROVIDER_ERROR", "PROVIDER_ERROR"),
                quotes.stream().map(PriceQuoteResponse::status).toList());
    }

    @ParameterizedTest
    @MethodSource("invalidPayloads")
    void rejectsCorruptAvailableQuotes(Integer nights, BigDecimal price, BigDecimal fees, BigDecimal total,
                                       Integer availableRooms) {
        when(gateway.fetch(eq(PriceProvider.BOOKING), any())).thenReturn(Result.success(
                quote(nights, price, fees, total, true, availableRooms)));
        when(gateway.fetch(eq(PriceProvider.AGODA), any())).thenReturn(Result.ERROR);

        List<PriceQuoteResponse> quotes = compare().quotes();

        assertEquals(List.of("AVAILABLE", "PROVIDER_ERROR", "PROVIDER_ERROR"),
                quotes.stream().map(PriceQuoteResponse::status).toList());
        assertFalse(quotes.get(1).bestValue());
    }

    private static Stream<Arguments> invalidPayloads() {
        BigDecimal negative = BigDecimal.ONE.negate();
        return Stream.of(
                Arguments.of(2, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ONE, 1),
                Arguments.of(null, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ONE, 1),
                Arguments.of(3, negative, BigDecimal.ZERO, BigDecimal.ONE, 1),
                Arguments.of(3, null, BigDecimal.ZERO, BigDecimal.ONE, 1),
                Arguments.of(3, BigDecimal.ONE, negative, BigDecimal.ONE, 1),
                Arguments.of(3, BigDecimal.ONE, null, BigDecimal.ONE, 1),
                Arguments.of(3, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ZERO, 1),
                Arguments.of(3, BigDecimal.ONE, BigDecimal.ZERO, negative, 1),
                Arguments.of(3, BigDecimal.ONE, BigDecimal.ZERO, null, 1),
                Arguments.of(3, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ONE, null),
                Arguments.of(3, BigDecimal.TEN, BigDecimal.ZERO, BigDecimal.valueOf(29), 1));
    }

    @Test
    void usesExactStayTotalEvenWhenNightlyAverageIsRounded() {
        BigDecimal total = DIRECT_TOTAL.add(BigDecimal.ONE);
        when(gateway.fetch(any(), any())).thenReturn(Result.success(
                quote(3, new BigDecimal("1000000"), BigDecimal.ZERO, DIRECT_TOTAL, true, 3)));
        var result = compare(total);
        assertEquals(total, result.quotes().getFirst().totalPrice());
        assertEquals(false, result.quotes().getFirst().bestValue());
    }

    private PriceComparisonResponse compare() {
        return compare(null);
    }

    private PriceComparisonResponse compare(BigDecimal exact) {
        RoomResponse room = new RoomResponse(ROOM_ID, ACCOMMODATION_ID, null, "Deluxe Ocean View",
                new BigDecimal("1000000"), null, RoomStatus.AVAILABLE, 2, exact);
        when(rooms.getAvailableRoom(ACCOMMODATION_ID, ROOM_ID, CHECK_IN, CHECK_OUT, 2))
                .thenReturn(new RoomService.AvailableRoom(room, "Villa Azure"));
        return service.compare(ACCOMMODATION_ID, ROOM_ID, CHECK_IN, CHECK_OUT, 1, 2);
    }

    private ProviderQuoteResponse quote(Integer nights, BigDecimal price, BigDecimal fees, BigDecimal total,
                                        Boolean available, Integer availableRooms) {
        return providerQuote(ROOM_ID, "VND", nights, price, fees, total, available, availableRooms);
    }

    private ProviderQuoteResponse providerQuote(UUID roomId, String currency, Integer nights,
            BigDecimal price, BigDecimal fees, BigDecimal total, Boolean available, Integer availableRooms) {
        return new ProviderQuoteResponse(null, null, null, ACCOMMODATION_ID, roomId, "Villa Azure",
                "Deluxe Ocean View", CHECK_IN, CHECK_OUT, 1, 2, nights, price, fees, total, currency,
                available, availableRooms, true, "https://www.booking.com/searchresults.html?ss=Villa+Azure");
    }
}
