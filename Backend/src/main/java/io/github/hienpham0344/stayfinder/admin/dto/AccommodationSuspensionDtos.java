package io.github.hienpham0344.stayfinder.admin.dto;

import io.github.hienpham0344.stayfinder.common.enums.AccommodationStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class AccommodationSuspensionDtos {
    private AccommodationSuspensionDtos() { }

    public enum Decision { KEEP, TRANSFER, CANCEL }

    public record DecisionRequest(@NotNull Decision decision, UUID replacementAccommodationId,
                                  @NotBlank @Size(max = 1000) String reason,
                                  @NotNull @PositiveOrZero Long expectedVersion, @NotBlank String impactKey) { }

    public record AccommodationView(UUID id, String name, AccommodationStatus status, long version) { }

    public record DetailImpact(UUID detailId, LocalDate checkIn, LocalDate checkOut,
                               BigDecimal subtotal, BigDecimal netAmount, int guests) { }

    public record BookingImpact(UUID bookingId, UUID userId, String status,
                                List<DetailImpact> affectedDetails, BigDecimal affectedSubtotal,
                                BigDecimal affectedNetAmount) { }

    public record Impact(AccommodationView accommodation, List<BookingImpact> futureBookings,
                         int affectedDetailCount, BigDecimal affectedSubtotal,
                         BigDecimal affectedNetAmount, String impactKey) { }

    public record DecisionResult(Decision decision, UUID accommodationId, int affectedDetailCount,
                                 BigDecimal affectedSubtotal, BigDecimal affectedNetAmount,
                                 AccommodationStatus status) { }
}
