package io.github.hienpham0344.booking.quote;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.Normalizer;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.Locale;

@Service
public class QuoteService {
    private static final BigDecimal BPS_DIVISOR = new BigDecimal("10000");
    private static final BigDecimal FEE_CAP_FACTOR = new BigDecimal("0.03");
    private static final HexFormat UPPER_HEX = HexFormat.of().withUpperCase();

    public QuoteResponse quote(QuoteRequest request) {
        if (!request.isDateRangeValid()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Stay must be between 1 and 365 nights");
        }
        int nights = Math.toIntExact(ChronoUnit.DAYS.between(request.checkIn(), request.checkOut()));
        String varianceKey = request.accommodationId() + ":" + request.roomId()
                + ":" + request.checkIn() + ":" + request.checkOut();
        byte[] digest = sha256(varianceKey);

        // Booking.com uses bytes [0..15] of the SHA-256 digest for independent variance vs Agoda.
        int uRate = uint16(digest, 0);
        int uTax = uint16(digest, 2);
        int uFee = uint16(digest, 4);
        int availableRooms = 1 + ((digest[6] & 0xFF) % 6);
        boolean refundable = (digest[7] & 1) == 0;

        // Base nightly factor in [0.8600, 1.1400]
        BigDecimal rateFactor = BigDecimal.valueOf(8600L + (uRate % 2801)).divide(BPS_DIVISOR, 4, RoundingMode.UNNECESSARY);
        BigDecimal pricePerNight = request.referencePricePerNight()
                .multiply(rateFactor)
                .setScale(0, RoundingMode.HALF_UP)
                .max(BigDecimal.ONE);

        BigDecimal subtotal = pricePerNight
                .multiply(BigDecimal.valueOf(nights))
                .multiply(BigDecimal.valueOf(request.rooms()));

        // Realistic tax [4.50%, 9.00%] + modest per-room service fee capped at 3% of subtotal
        BigDecimal taxFactor = BigDecimal.valueOf(450L + (uTax % 451)).divide(BPS_DIVISOR, 4, RoundingMode.UNNECESSARY);
        BigDecimal taxes = subtotal.multiply(taxFactor).setScale(0, RoundingMode.HALF_UP);
        BigDecimal rawFee = BigDecimal.valueOf(10_000L + (uFee % 21) * 1_000L)
                .multiply(BigDecimal.valueOf(request.rooms()));
        BigDecimal feeCap = subtotal.multiply(FEE_CAP_FACTOR).setScale(0, RoundingMode.HALF_UP);
        BigDecimal taxesAndFees = taxes.add(rawFee.min(feeCap));
        BigDecimal totalPrice = subtotal.add(taxesAndFees);

        String hotelHex = shortHashId(request.accommodationId().toString());
        String roomHex = shortHashId(request.roomId().toString());
        String hotelSlug = slugify(request.accommodationName(), "property");
        String roomSlug = slugify(request.roomName(), "room");
        String bookingUrl = "https://www.booking.com/hotel/vn/" + hotelSlug + "-" + hotelHex.toLowerCase(Locale.ROOT)
                + ".html?room=" + roomSlug + "-" + roomHex.toLowerCase(Locale.ROOT)
                + "&checkin=" + request.checkIn()
                + "&checkout=" + request.checkOut()
                + "&group_adults=" + request.guests()
                + "&no_rooms=" + request.rooms();

        return new QuoteResponse(
                "BOOKING",
                "BKG-H-" + hotelHex,
                "BKG-R-" + roomHex,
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
                totalPrice,
                request.currency(),
                availableRooms,
                refundable,
                bookingUrl);
    }

    static String shortHashId(String canonicalUuid) {
        return UPPER_HEX.formatHex(sha256(canonicalUuid), 0, 4);
    }

    static String slugify(String raw, String fallback) {
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        String ascii = Normalizer.normalize(raw, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .replace('đ', 'd')
                .replace('Đ', 'd')
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-+|-+$", "");
        return ascii.isEmpty() ? fallback : ascii;
    }

    private static int uint16(byte[] bytes, int offset) {
        return ((bytes[offset] & 0xFF) << 8) | (bytes[offset + 1] & 0xFF);
    }

    private static byte[] sha256(String input) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
