package io.github.hienpham0344.stayfinder.pricecomparison.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

public record ProviderQuoteRequest(
        UUID accommodationId,
        UUID roomId,
        String accommodationName,
        String roomName,
        BigDecimal referencePricePerNight,
        LocalDate checkIn,
        LocalDate checkOut,
        int rooms,
        int guests,
        String currency) {
}
