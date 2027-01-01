package io.github.hienpham0344.stayfinder.pricecomparison.dto;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record PriceComparisonResponse(
        UUID accommodationId,
        UUID roomId,
        String accommodationName,
        String roomName,
        LocalDate checkIn,
        LocalDate checkOut,
        int rooms,
        int guests,
        int nights,
        String dataMode,
        List<PriceQuoteResponse> quotes) {
    public PriceComparisonResponse(UUID accommodationId, UUID roomId, String accommodationName, String roomName,
                                   LocalDate checkIn, LocalDate checkOut, int rooms, int guests, int nights,
                                   List<PriceQuoteResponse> quotes) {
        this(accommodationId, roomId, accommodationName, roomName, checkIn, checkOut, rooms, guests, nights, "SANDBOX", quotes);
    }
}
