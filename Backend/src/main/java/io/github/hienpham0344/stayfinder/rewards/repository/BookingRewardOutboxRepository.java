package io.github.hienpham0344.stayfinder.rewards.repository;

import io.github.hienpham0344.stayfinder.rewards.entity.BookingRewardOutbox;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BookingRewardOutboxRepository extends JpaRepository<BookingRewardOutbox, UUID> {
    /** Idempotent on booking_id. @return 1 if inserted, 0 if already present. */
    @Transactional
    @Modifying
    @Query(value = "insert into booking_reward_outbox(booking_id,user_id,paid_amount,earn_vnd_per_point,status,retry_count,created_at) "
            + "values (:bookingId,:userId,:paid,:rate,'PENDING',0,:now) on conflict (booking_id) do nothing", nativeQuery = true)
    int insertIfAbsent(@Param("bookingId") UUID bookingId, @Param("userId") UUID userId, @Param("paid") BigDecimal paid,
                       @Param("rate") long rate, @Param("now") Instant now);

    /** Final lease expired on the last attempt: quarantine instead of a 9th claim. */
    @Transactional
    @Modifying
    @Query(value = "update booking_reward_outbox set status='QUARANTINED', quarantined_at=:now, last_error='LEASE_EXPIRED', claim_token=null, claim_until=null "
            + "where status='PENDING' and retry_count>=:maxAttempts and claim_until is not null and claim_until<=:now", nativeQuery = true)
    int quarantineExhaustedLeases(@Param("now") Instant now, @Param("maxAttempts") int maxAttempts);

    @Transactional
    @Query(value = "with c as (select booking_id from booking_reward_outbox where status='PENDING' and retry_count<:maxAttempts "
            + "and (next_retry_at is null or next_retry_at<=:now) and (claim_until is null or claim_until<=:now) "
            + "order by coalesce(next_retry_at,created_at), booking_id limit :batch for update skip locked) "
            + "update booking_reward_outbox o set claim_token=:token, claim_until=:until, retry_count=o.retry_count+1 "
            + "from c where o.booking_id=c.booking_id returning o.booking_id as bookingId, o.retry_count as attempt", nativeQuery = true)
    List<RewardOutboxClaim> claim(@Param("now") Instant now, @Param("until") Instant until, @Param("token") UUID token,
                                  @Param("maxAttempts") int maxAttempts, @Param("batch") int batch);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from BookingRewardOutbox o where o.bookingId=:id and o.claimToken=:token and o.status=io.github.hienpham0344.stayfinder.rewards.entity.BookingRewardOutbox$Status.PENDING")
    Optional<BookingRewardOutbox> lockClaimed(@Param("id") UUID id, @Param("token") UUID token);

    @Transactional
    @Modifying
    @Query(value = "update booking_reward_outbox set claim_token=null, claim_until=null, next_retry_at=:next, last_error=:error, "
            + "status=case when :quarantinedAt is null then 'PENDING' else 'QUARANTINED' end, quarantined_at=:quarantinedAt "
            + "where booking_id=:id and claim_token=:token and status='PENDING'", nativeQuery = true)
    int recordFailure(@Param("id") UUID id, @Param("token") UUID token, @Param("next") Instant next,
                      @Param("error") String error, @Param("quarantinedAt") Instant quarantinedAt);

    @Transactional
    @Modifying
    @Query(value = "update booking_reward_outbox set claim_token=null, claim_until=null, retry_count=greatest(retry_count-1,0) "
            + "where booking_id=:id and claim_token=:token and status='PENDING'", nativeQuery = true)
    int releaseClaim(@Param("id") UUID id, @Param("token") UUID token);

    @Query("select o from BookingRewardOutbox o where o.status=io.github.hienpham0344.stayfinder.rewards.entity.BookingRewardOutbox$Status.QUARANTINED order by o.quarantinedAt desc, o.bookingId desc")
    Page<BookingRewardOutbox> findQuarantined(Pageable pageable);

    @Transactional
    @Modifying
    @Query(value = "update booking_reward_outbox set status='PENDING', retry_count=0, next_retry_at=null, last_error=null, quarantined_at=null, "
            + "claim_token=null, claim_until=null where booking_id=:id and status='QUARANTINED'", nativeQuery = true)
    int requeueQuarantined(@Param("id") UUID id);

    @Transactional
    @Modifying
    @Query(value = "delete from booking_reward_outbox where booking_id=:id and status <> 'DONE'", nativeQuery = true)
    int deleteUnprocessedByBookingId(@Param("id") UUID id);
}
