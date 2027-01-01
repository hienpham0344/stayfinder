package io.github.hienpham0344.stayfinder.security.reset;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "password_resets")
@Getter @Setter
public class PasswordReset {
    @Id private UUID userId;
    private String email;
    private long authVersion;
    private Instant requestedAt;
    private Instant mailDue;
    private String tokenHash;
    private Instant expiresAt;
}
