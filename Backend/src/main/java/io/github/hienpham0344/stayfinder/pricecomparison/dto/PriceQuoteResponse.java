package io.github.hienpham0344.stayfinder.pricecomparison.dto;

import java.math.BigDecimal;

public record PriceQuoteResponse(
        PriceProvider provider,
        String status,
        BigDecimal pricePerNight,
        BigDecimal taxesAndFees,
        BigDecimal totalPrice,
        String currency,
        Integer availableRooms,
        boolean refundable,
        boolean bestValue,
        String bookingUrl,
        String message) {

    public PriceQuoteResponse withBestValue(boolean value) {
        return new PriceQuoteResponse(provider, status, pricePerNight, taxesAndFees, totalPrice, currency,
                availableRooms, refundable, value, bookingUrl, message);
    }
}
