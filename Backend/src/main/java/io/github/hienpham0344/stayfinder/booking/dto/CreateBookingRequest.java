package io.github.hienpham0344.stayfinder.booking.dto;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
public record CreateBookingRequest(@NotNull UUID accommodationId, @NotNull UUID roomId,
                                   @NotNull LocalDate checkIn, @NotNull LocalDate checkOut,
                                   @Min(1) @Max(1) int quantity, @Min(1) int guests, UUID voucherId,
                                   @Size(max = 40) String promotionCode,
                                   @Positive BigDecimal expectedTotalPrice) {
    public CreateBookingRequest(UUID accommodationId, UUID roomId, LocalDate checkIn, LocalDate checkOut, int quantity, int guests) {
        this(accommodationId, roomId, checkIn, checkOut, quantity, guests, null, null, null);
    }
    public CreateBookingRequest(UUID accommodationId, UUID roomId, LocalDate checkIn, LocalDate checkOut, int quantity, int guests, UUID voucherId) {
        this(accommodationId, roomId, checkIn, checkOut, quantity, guests, voucherId, null, null);
    }
    public CreateBookingRequest(UUID accommodationId, UUID roomId, LocalDate checkIn, LocalDate checkOut, int quantity, int guests, UUID voucherId, String promotionCode) {
        this(accommodationId, roomId, checkIn, checkOut, quantity, guests, voucherId, promotionCode, null);
    }
}
