package io.github.hienpham0344.stayfinder.pricecomparison.dto;

import com.fasterxml.jackson.annotation.JsonAlias;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

public record ProviderQuoteResponse(
        String provider,
        String providerHotelId,
        String providerRoomId,
        UUID accommodationId,
        UUID roomId,
        String accommodationName,
        String roomName,
        LocalDate checkIn,
        LocalDate checkOut,
        Integer rooms,
        Integer guests,
        Integer nights,
        BigDecimal pricePerNight,
        BigDecimal taxesAndFees,
        BigDecimal totalPrice,
        String currency,
        Boolean available,
        @JsonAlias("roomsAvailable") Integer availableRooms,
        boolean refundable,
        String bookingUrl) {
}
