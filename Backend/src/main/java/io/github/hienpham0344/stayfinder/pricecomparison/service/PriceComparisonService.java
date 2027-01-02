package io.github.hienpham0344.stayfinder.pricecomparison.service;

import io.github.hienpham0344.stayfinder.booking.service.BookingPolicy;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceComparisonResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceProvider;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceQuoteResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteRequest;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteResponse;
import io.github.hienpham0344.stayfinder.room.dto.RoomResponse;
import io.github.hienpham0344.stayfinder.room.service.RoomService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.task.VirtualThreadTaskExecutor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;

@Service
public class PriceComparisonService {
    private static final Logger log = LoggerFactory.getLogger(PriceComparisonService.class);
    private static final Executor PROVIDER_EXECUTOR = new VirtualThreadTaskExecutor("price-provider-");
    private static final String AVAILABLE = "AVAILABLE";
    private static final String UNAVAILABLE = "UNAVAILABLE";
    private static final String TIMEOUT = "TIMEOUT";
    private static final String PROVIDER_ERROR = "PROVIDER_ERROR";
    private final RoomService roomService;
    private final PriceProviderGateway providerGateway;
    private final BookingPolicy bookingPolicy;

    public PriceComparisonService(RoomService roomService, PriceProviderGateway providerGateway) {
        this(roomService, providerGateway, new BookingPolicy(Clock.systemUTC(), 15, "Asia/Ho_Chi_Minh", "12:00"));
    }

    @Autowired
    public PriceComparisonService(RoomService roomService, PriceProviderGateway providerGateway, BookingPolicy bookingPolicy) {
        this.roomService = roomService;
        this.providerGateway = providerGateway;
        this.bookingPolicy = bookingPolicy;
    }

    public PriceComparisonResponse compare(UUID accommodationId, UUID roomId, LocalDate checkIn,
                                           LocalDate checkOut, int rooms, int guests) {
        if (rooms != 1) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }

        RoomService.AvailableRoom availableRoom = roomService.getAvailableRoom(accommodationId, roomId, checkIn,
                checkOut, guests);
        RoomResponse room = availableRoom.room();
        int nights = Math.toIntExact(ChronoUnit.DAYS.between(checkIn, checkOut));
        ProviderQuoteRequest request = new ProviderQuoteRequest(accommodationId, roomId,
                availableRoom.accommodationName(), room.name(), room.price(), checkIn, checkOut, rooms, guests, "VND");

        CompletableFuture<PriceQuoteResponse> booking = fetchAsync(PriceProvider.BOOKING, request, nights);
        CompletableFuture<PriceQuoteResponse> agoda = fetchAsync(PriceProvider.AGODA, request, nights);
        BigDecimal stayfinderTotal = room.stayTotal() != null ? room.stayTotal()
                : room.price().multiply(BigDecimal.valueOf(nights));
        boolean stayfinderRefundable = checkIn.isAfter(bookingPolicy.today());
        PriceQuoteResponse stayfinder = new PriceQuoteResponse(PriceProvider.STAYFINDER, AVAILABLE,
                room.price(), BigDecimal.ZERO, stayfinderTotal, "VND", rooms, stayfinderRefundable, false, null,
                "Đặt trực tiếp với StayFinder");
        List<PriceQuoteResponse> quotes = List.of(stayfinder, booking.join(), agoda.join());
        BigDecimal bestTotal = quotes.stream()
                .filter(quote -> AVAILABLE.equals(quote.status()) && quote.totalPrice() != null)
                .map(PriceQuoteResponse::totalPrice)
                .min(BigDecimal::compareTo)
                .orElse(null);
        List<PriceQuoteResponse> markedQuotes = quotes.stream()
                .map(quote -> quote.withBestValue(bestTotal != null
                        && AVAILABLE.equals(quote.status())
                        && quote.totalPrice() != null
                        && quote.totalPrice().compareTo(bestTotal) == 0))
                .toList();

        String mode = "LIVE".equals(providerGateway.dataMode()) ? "LIVE" : "SANDBOX";
        return new PriceComparisonResponse(accommodationId, roomId, availableRoom.accommodationName(), room.name(),
                checkIn, checkOut, rooms, guests, nights, mode, markedQuotes);
    }

    private CompletableFuture<PriceQuoteResponse> fetchAsync(PriceProvider provider, ProviderQuoteRequest request,
                                                            int nights) {
        return CompletableFuture.supplyAsync(() -> providerQuote(provider, request, nights), PROVIDER_EXECUTOR)
                .exceptionally(exception -> {
                    log.warn("Price provider {} quote failed: {}", provider, exception.getCause());
                    return providerError(provider);
                });
    }

    private PriceQuoteResponse providerQuote(PriceProvider provider, ProviderQuoteRequest request, int nights) {
        PriceProviderGateway.Result result = providerGateway.fetch(provider, request);
        return switch (result.outcome()) {
            case SUCCESS -> validateQuote(provider, request, result.quote(), nights);
            case TIMEOUT -> noQuote(provider, TIMEOUT, "Nhà cung cấp phản hồi quá thời gian chờ");
            case ERROR -> providerError(provider);
        };
    }

    private PriceQuoteResponse validateQuote(PriceProvider provider, ProviderQuoteRequest request,
                                             ProviderQuoteResponse quote, int nights) {
        if (quote == null || !matchesRequest(quote, request)) {
            return providerError(provider);
        }
        Integer availableRooms = quote.availableRooms();
        if (Boolean.FALSE.equals(quote.available()) || (availableRooms != null && availableRooms <= 0)) {
            return noQuote(provider, UNAVAILABLE, "Nhà cung cấp hiện không còn phòng");
        }
        if (availableRooms == null || !"VND".equals(quote.currency()) || !Integer.valueOf(nights).equals(quote.nights())
                || quote.pricePerNight() == null || quote.pricePerNight().signum() < 0
                || quote.taxesAndFees() == null || quote.taxesAndFees().signum() < 0
                || quote.totalPrice() == null || quote.totalPrice().signum() <= 0
                || quote.pricePerNight().multiply(BigDecimal.valueOf(nights)).add(quote.taxesAndFees())
                        .compareTo(quote.totalPrice()) != 0) {
            return providerError(provider);
        }
        return new PriceQuoteResponse(provider, AVAILABLE, quote.pricePerNight(), quote.taxesAndFees(),
                quote.totalPrice(), quote.currency(), availableRooms, quote.refundable(), false,
                quote.bookingUrl(), "Báo giá mô phỏng từ " + provider.name());
    }

    private PriceQuoteResponse providerError(PriceProvider provider) {
        return noQuote(provider, PROVIDER_ERROR, "Nhà cung cấp không trả về báo giá hợp lệ");
    }

    private PriceQuoteResponse noQuote(PriceProvider provider, String status, String message) {
        return new PriceQuoteResponse(provider, status, null, null, null, "VND", null,
                false, false, null, message);
    }

    private boolean matchesRequest(ProviderQuoteResponse quote, ProviderQuoteRequest request) {
        return request.accommodationId().equals(quote.accommodationId())
                && request.roomId().equals(quote.roomId())
                && request.checkIn().equals(quote.checkIn())
                && request.checkOut().equals(quote.checkOut())
                && Integer.valueOf(request.rooms()).equals(quote.rooms())
                && Integer.valueOf(request.guests()).equals(quote.guests());
    }
}
