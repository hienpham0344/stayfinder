package io.github.hienpham0344.stayfinder.pricecomparison.service;

import io.github.hienpham0344.stayfinder.accommodation.dto.AccommodationDetailResponse;
import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationService;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceComparisonResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceProvider;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceQuoteResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteRequest;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteResponse;
import io.github.hienpham0344.stayfinder.room.dto.RoomResponse;
import io.github.hienpham0344.stayfinder.room.service.RoomService;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
public class PriceComparisonService {
    private static final String AVAILABLE = "AVAILABLE";
    private static final String UNAVAILABLE = "UNAVAILABLE";
    private final AccommodationService accommodationService;
    private final RoomService roomService;
    private final PriceProviderGateway providerGateway;

    public PriceComparisonService(AccommodationService accommodationService, RoomService roomService,
                                  PriceProviderGateway providerGateway) {
        this.accommodationService = accommodationService;
        this.roomService = roomService;
        this.providerGateway = providerGateway;
    }

    public PriceComparisonResponse compare(UUID accommodationId, UUID roomId, LocalDate checkIn,
                                           LocalDate checkOut, int rooms, int guests) {
        if (accommodationId == null || roomId == null || checkIn == null || checkOut == null
                || !checkIn.isBefore(checkOut) || rooms < 1 || rooms > 20 || guests < 1 || guests > 100) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }

        AccommodationDetailResponse detail = accommodationService.get(accommodationId);
        RoomResponse room = roomService.listAvailable(accommodationId, checkIn, checkOut, guests,
                        0, 100, List.of("price,asc")).stream()
                .filter(candidate -> candidate.id().equals(roomId))
                .findFirst()
                .orElseThrow(() -> new BusinessException(ErrorCode.ROOM_NOT_AVAILABLE));
        if (room.price() == null || room.price().signum() <= 0) {
            throw new BusinessException(ErrorCode.ROOM_NOT_AVAILABLE);
        }

        int nights = Math.toIntExact(ChronoUnit.DAYS.between(checkIn, checkOut));
        ProviderQuoteRequest request = new ProviderQuoteRequest(accommodationId, roomId,
                detail.accommodation().name(), room.name(), room.price(), checkIn, checkOut, rooms, guests, "VND");

        List<PriceQuoteResponse> quotes = new ArrayList<>();
        BigDecimal stayfinderTotal = room.price().multiply(BigDecimal.valueOf(nights))
                .multiply(BigDecimal.valueOf(rooms));
        quotes.add(new PriceQuoteResponse(PriceProvider.STAYFINDER, AVAILABLE, room.price(), BigDecimal.ZERO,
                stayfinderTotal, "VND", rooms, true, false, null, "Đặt trực tiếp với StayFinder"));
        quotes.add(providerQuote(PriceProvider.BOOKING, request));
        quotes.add(providerQuote(PriceProvider.AGODA, request));

        quotes.sort(Comparator
                .comparing((PriceQuoteResponse quote) -> !AVAILABLE.equals(quote.status()))
                .thenComparing(PriceQuoteResponse::totalPrice, Comparator.nullsLast(Comparator.naturalOrder())));
        BigDecimal bestTotal = quotes.stream()
                .filter(quote -> AVAILABLE.equals(quote.status()))
                .map(PriceQuoteResponse::totalPrice)
                .min(BigDecimal::compareTo)
                .orElse(stayfinderTotal);
        List<PriceQuoteResponse> markedQuotes = quotes.stream()
                .map(quote -> quote.withBestValue(AVAILABLE.equals(quote.status())
                        && quote.totalPrice().compareTo(bestTotal) == 0))
                .toList();

        return new PriceComparisonResponse(accommodationId, roomId, detail.accommodation().name(), room.name(),
                checkIn, checkOut, rooms, guests, nights, markedQuotes);
    }

    private PriceQuoteResponse providerQuote(PriceProvider provider, ProviderQuoteRequest request) {
        Optional<ProviderQuoteResponse> response = providerGateway.fetch(provider, request);
        if (response.isEmpty() || !matchesRequest(response.get(), request)
                || response.get().availableRooms() < request.rooms()) {
            return new PriceQuoteResponse(provider, UNAVAILABLE, null, null, null, "VND", null,
                    false, false, null, "Nhà cung cấp hiện không có báo giá cho phòng này");
        }
        ProviderQuoteResponse quote = response.get();
        return new PriceQuoteResponse(provider, AVAILABLE, quote.pricePerNight(), quote.taxesAndFees(),
                quote.totalPrice(), quote.currency(), quote.availableRooms(), quote.refundable(), false,
                quote.bookingUrl(), "Báo giá mô phỏng từ " + provider.name());
    }

    private boolean matchesRequest(ProviderQuoteResponse quote, ProviderQuoteRequest request) {
        return request.accommodationId().equals(quote.accommodationId())
                && request.roomId().equals(quote.roomId())
                && request.checkIn().equals(quote.checkIn())
                && request.checkOut().equals(quote.checkOut())
                && request.rooms() == quote.rooms()
                && request.guests() == quote.guests()
                && "VND".equals(quote.currency())
                && quote.pricePerNight() != null && quote.pricePerNight().signum() > 0
                && quote.totalPrice() != null && quote.totalPrice().signum() > 0;
    }
}
