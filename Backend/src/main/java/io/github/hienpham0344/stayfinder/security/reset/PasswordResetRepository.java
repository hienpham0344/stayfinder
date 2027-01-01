package io.github.hienpham0344.stayfinder.security.reset;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface PasswordResetRepository extends JpaRepository<PasswordReset, UUID> {
    @Modifying
    @Query("delete from PasswordReset r where r.expiresAt < :now")
    void removeExpired(@Param("now") Instant now);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<PasswordReset> findByUserId(UUID userId);

    @Query("select r.userId from PasswordReset r where r.tokenHash = :hash")
    Optional<UUID> owner(@Param("hash") String hash);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<PasswordReset> findFirstByMailDueBeforeOrderByMailDueAsc(Instant now);
}
