package io.github.hienpham0344.booking.quote;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.temporal.ChronoUnit;

@Service
public class QuoteService {
    private static final BigDecimal RATE_FACTOR = new BigDecimal("0.98");
    private static final BigDecimal TAX_FACTOR = new BigDecimal("0.12");
    private static final BigDecimal SERVICE_FEE_PER_ROOM = new BigDecimal("50000");

    public QuoteResponse quote(QuoteRequest request) {
        if (!request.isDateRangeValid()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Stay must be between 1 and 365 nights");
        }
        int nights = Math.toIntExact(ChronoUnit.DAYS.between(request.checkIn(), request.checkOut()));
        BigDecimal pricePerNight = request.referencePricePerNight().multiply(RATE_FACTOR)
                .setScale(0, RoundingMode.HALF_UP);
        BigDecimal subtotal = pricePerNight
                .multiply(BigDecimal.valueOf(nights))
                .multiply(BigDecimal.valueOf(request.rooms()));
        BigDecimal taxes = subtotal.multiply(TAX_FACTOR).setScale(0, RoundingMode.HALF_UP);
        BigDecimal fees = SERVICE_FEE_PER_ROOM.multiply(BigDecimal.valueOf(request.rooms()));
        BigDecimal taxesAndFees = taxes.add(fees);

        return new QuoteResponse(
                "BOOKING",
                "BKG-H-" + shortId(request.accommodationId().toString()),
                "BKG-R-" + shortId(request.roomId().toString()),
                request.accommodationId(),
                request.roomId(),
                request.accommodationName(),
                request.roomName(),
                request.checkIn(),
                request.checkOut(),
                request.rooms(),
                request.guests(),
                nights,
                pricePerNight,
                taxesAndFees,
                subtotal.add(taxesAndFees),
                request.currency(),
                5,
                true,
                "https://www.booking.com/searchresults.html?ss="
                        + URLEncoder.encode(request.accommodationName(), StandardCharsets.UTF_8)
                        + "&checkin=" + request.checkIn() + "&checkout=" + request.checkOut()
                        + "&group_adults=" + request.guests() + "&no_rooms=" + request.rooms());
    }

    private String shortId(String value) {
        return value.replace("-", "").substring(0, 8).toUpperCase();
    }
}
