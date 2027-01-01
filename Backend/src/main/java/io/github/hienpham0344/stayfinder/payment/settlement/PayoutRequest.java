package io.github.hienpham0344.stayfinder.payment.settlement;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;

public record PayoutRequest(
        @NotNull @Positive @Digits(integer = 24, fraction = 0) BigDecimal expectedPayout,
        @NotBlank @Pattern(regexp = "[A-Za-z0-9][A-Za-z0-9._/-]{0,127}") String transferReference,
        @NotBlank @Size(max = 2048) String proofUrl) {}
