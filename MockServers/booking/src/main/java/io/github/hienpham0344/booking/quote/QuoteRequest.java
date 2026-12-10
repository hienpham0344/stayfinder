package io.github.hienpham0344.booking.quote;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

public record QuoteRequest(
        @NotNull UUID accommodationId,
        @NotNull UUID roomId,
        @NotBlank String accommodationName,
        @NotBlank String roomName,
        @NotNull @DecimalMin("1") BigDecimal referencePricePerNight,
        @NotNull LocalDate checkIn,
        @NotNull LocalDate checkOut,
        @Positive int rooms,
        @Positive int guests,
        @NotBlank @Pattern(regexp = "VND") String currency) {

    @AssertTrue(message = "stay must be between 1 and 365 nights")
    public boolean isDateRangeValid() {
        return checkIn != null && checkOut != null && checkOut.isAfter(checkIn)
                && ChronoUnit.DAYS.between(checkIn, checkOut) <= 365;
    }
}
