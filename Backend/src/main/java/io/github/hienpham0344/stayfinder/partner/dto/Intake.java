package io.github.hienpham0344.stayfinder.partner.dto;

import jakarta.validation.constraints.*;
import java.util.UUID;
import java.time.Instant;
import io.github.hienpham0344.stayfinder.partner.entity.PartnerApplication.Status;

public final class Intake {
    private Intake() {}
    public record Form(@NotBlank @Size(max=100) String representative,
                       @NotBlank @Email @Size(max=254) String email,
                       @NotBlank @Pattern(regexp="[+]?[0-9]{9,15}") String phone,
                       @NotBlank @Size(max=200) String businessName,
                       @NotBlank @Pattern(regexp="[0-9]{10}([0-9]{2}|-?[0-9]{3})?") String taxCode,
                       @NotBlank @Size(max=50) String registrationNumber,
                       @NotBlank @Size(max=400) String address,
                       @NotBlank @Size(max=2000) String description,
                       @Size(max=2800000) String certificate, @Size(max=2800000) String photo,
                       @Size(max=64) String token) {}
    public record Action(@NotBlank @Size(max=64) String token, @Size(max=72) String password) {}
    public record Resend(@NotBlank @Email @Size(max=254) String email) {}
    public record Decision(@NotNull Status status, @NotBlank @Size(max=1000) String reason, @NotNull Long version) {}
    public record Proof(String certificate, String photo) {}
    public record Receipt(UUID id, String businessName, Instant createdAt, Status status, String reason, Form form) {}
}
