package io.github.hienpham0344.booking.quote;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

public record QuoteResponse(
        String provider,
        String providerHotelId,
        String providerRoomId,
        UUID accommodationId,
        UUID roomId,
        String accommodationName,
        String roomName,
        LocalDate checkIn,
        LocalDate checkOut,
        int rooms,
        int guests,
        int nights,
        BigDecimal pricePerNight,
        BigDecimal taxesAndFees,
        BigDecimal totalPrice,
        String currency,
        int availableRooms,
        boolean refundable,
        String bookingUrl) {
}
