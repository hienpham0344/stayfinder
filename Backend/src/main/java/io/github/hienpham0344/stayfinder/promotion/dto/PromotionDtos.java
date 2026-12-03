package io.github.hienpham0344.stayfinder.promotion.dto;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public final class PromotionDtos {
    private PromotionDtos() {}
    public record Create(@NotNull UUID accommodationId, @NotBlank @Size(max = 40) String code,
                         @NotBlank @Size(max = 160) String title, @Min(1) @Max(80) int discountPercent,
                         @NotNull @DecimalMin("0") @DecimalMax("9223372036854775807") @Digits(integer = 19, fraction = 0) BigDecimal minSpend,
                         @Min(1) Integer usageLimit, @NotNull LocalDate validUntil) {}
    public record ChangeStatus(@NotNull Boolean active, @Min(0) long version) {}
    public record View(UUID id, UUID accommodationId, String accommodationName, String code, String title,
                       int discountPercent, BigDecimal minSpend, int usageLimit, long used, long reserved,
                       LocalDate validUntil, boolean active, long version, Instant createdAt) {}
    public record Discount(UUID promotionId, String code, BigDecimal amount, String policy) {
        public static Discount none() { return new Discount(null, null, BigDecimal.ZERO, null); }
    }
}
