package io.github.hienpham0344.stayfinder.security.signup;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
import java.time.Instant;
import java.util.Optional;

public interface PendingSignupRepository extends JpaRepository<PendingSignup, String> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<PendingSignup> findByEmail(String email);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<PendingSignup> findByTokenHash(String hash);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<PendingSignup> findFirstByMailDueBeforeOrderByMailDueAsc(Instant now);

    @Modifying
    @Query("delete from PendingSignup s where s.requestedAt < :cutoff")
    void removeExpired(@org.springframework.data.repository.query.Param("cutoff") Instant cutoff);
}
