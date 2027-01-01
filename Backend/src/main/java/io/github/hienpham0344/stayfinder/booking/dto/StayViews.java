package io.github.hienpham0344.stayfinder.booking.dto;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class StayViews {
    private StayViews() {}

    public record Room(UUID id, String name) {}
    public record Line(UUID detailId, String name, int quantity, LocalDate checkIn, LocalDate checkOut,
                       String status, BigDecimal amount, List<String> actions) {}
    public record Quote(boolean changing, List<Line> rooms) {}
    public record Cancel(@NotEmpty List<@NotNull UUID> detailIds, @NotNull @PositiveOrZero BigDecimal refundAmount) {}
    public record Action(@NotNull UUID detailId, @NotNull PartnerAction action, @Size(max=500) String note) {}
    public enum PartnerAction { IN, OUT, ABSENT, INCIDENT }
    public record Notice(UUID bookingId, UUID detailId, String name, String action, String note,
                         BigDecimal refundAmount, Instant createdAt) {}
}
