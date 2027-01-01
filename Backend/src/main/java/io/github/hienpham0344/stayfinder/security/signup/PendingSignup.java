package io.github.hienpham0344.stayfinder.security.signup;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.Instant;

@Entity @Table(name="pending_signups")
@Getter @Setter
public class PendingSignup {
    @Id private String email;
    private String fullName;
    private String passwordHash;
    private Instant requestedAt;
    private Instant mailDue;
    private String tokenHash;
    private Instant expiresAt;
}
