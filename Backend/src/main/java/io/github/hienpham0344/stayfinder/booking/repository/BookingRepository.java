package io.github.hienpham0344.stayfinder.booking.repository;

import org.springframework.data.jpa.repository.Modifying;
import org.springframework.transaction.annotation.Transactional;
import io.github.hienpham0344.stayfinder.booking.entity.Booking;
import io.github.hienpham0344.stayfinder.common.enums.BookingStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import jakarta.persistence.LockModeType;

import java.util.UUID;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface BookingRepository extends JpaRepository<Booking, UUID> {
    @Transactional
    @Modifying
    @Query(value = """
            with due as (
                select h.id from booking_change_holds h join bookings b on b.id=h.booking_id
                where h.status='PENDING' and h.expires_at<=:now
                order by h.expires_at,h.id limit :batch for update of b skip locked
            ), expired as (
                update booking_change_holds set status='EXPIRED'
                where id in (select id from due) and status='PENDING' returning payment_id
            )
            update payments set status='failed' where status='pending' and id in (select payment_id from expired)
            """, nativeQuery = true)
    int expireChangePayments(@Param("now") Instant now, @Param("batch") int batch);

    Page<Booking> findByUserId(UUID userId, Pageable pageable);
    Page<Booking> findByUserIdAndStatus(UUID userId, BookingStatus status, Pageable pageable);
    Optional<Booking> findByIdAndUserId(UUID id, UUID userId);
    boolean existsByIdAndUserId(UUID id, UUID userId);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from Booking b where b.id = :id")
    Optional<Booking> findForPaymentUpdate(@Param("id") UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from Booking b where b.id = :id and b.userId = :userId")
    Optional<Booking> findOwnedForPaymentUpdate(@Param("id") UUID id, @Param("userId") UUID userId);
    @Query("select b.id from Booking b where b.status=:status and b.expiresAt<=:now order by b.expiresAt,b.id")
    List<UUID> findExpiredIds(@Param("status") BookingStatus status, @Param("now") Instant now, Pageable pageable);
    @Query("select b.id from Booking b where b.status=:status and exists (select d.id from BookingDetail d where d.bookingId=b.id and d.checkOutDate<=:through) and not exists (select d.id from BookingDetail d where d.bookingId=b.id and (d.checkOutDate is null or d.checkOutDate>:through)) and b.totalPrice>0 and (select sum(p.amount) from Payment p where p.bookingId=b.id and p.status=io.github.hienpham0344.stayfinder.common.enums.PaymentStatus.SUCCESS)=b.totalPrice order by b.createdAt,b.id")
    List<UUID> findCompletableIds(@Param("status") BookingStatus status, @Param("through") LocalDate through, Pageable pageable);

    // ---- M1 starvation-free lifecycle claims (PostgreSQL FOR UPDATE SKIP LOCKED; each call commits its own lease) ----
    /** Poison rows whose lease expired on the last permitted attempt go straight to QUARANTINED (never a 9th claim). */
    @Transactional
    @Modifying
    @Query(value = "update bookings set lifecycle_quarantined_at=:now, lifecycle_last_error='LEASE_EXPIRED', lifecycle_claim_token=null, lifecycle_claim_until=null "
            + "where status in ('pending','confirmed') and lifecycle_quarantined_at is null and lifecycle_retry_count>=:maxAttempts "
            + "and lifecycle_claim_until is not null and lifecycle_claim_until<=:now", nativeQuery = true)
    int quarantineExhaustedLeases(@Param("now") Instant now, @Param("maxAttempts") int maxAttempts);

    @Transactional
    @Query(value = "with c as (select id from bookings where status='pending' and expires_at<=:now and lifecycle_quarantined_at is null "
            + "and lifecycle_retry_count<:maxAttempts and (lifecycle_next_retry_at is null or lifecycle_next_retry_at<=:now) "
            + "and (lifecycle_claim_until is null or lifecycle_claim_until<=:now) "
            + "order by coalesce(lifecycle_next_retry_at,expires_at), id limit :batch for update skip locked) "
            + "update bookings b set lifecycle_claim_token=:token, lifecycle_claim_until=:until, lifecycle_retry_count=b.lifecycle_retry_count+1 "
            + "from c where b.id=c.id returning b.id as id, b.lifecycle_retry_count as attempt", nativeQuery = true)
    List<LifecycleClaim> claimExpiredPending(@Param("now") Instant now, @Param("until") Instant until, @Param("token") UUID token,
                                             @Param("maxAttempts") int maxAttempts, @Param("batch") int batch);

    @Transactional
    @Query(value = "with c as (select b.id from bookings b where b.status='confirmed' and b.lifecycle_quarantined_at is null "
            + "and b.lifecycle_retry_count<:maxAttempts and (b.lifecycle_next_retry_at is null or b.lifecycle_next_retry_at<=:now) "
            + "and (b.lifecycle_claim_until is null or b.lifecycle_claim_until<=:now) "
            + "and (b.completion_deferred_until is null or b.completion_deferred_until<=:now) "
            + "and exists (select 1 from booking_details d where d.booking_id=b.id and d.check_out_date<=:through) "
            + "and not exists (select 1 from booking_details d where d.booking_id=b.id and (d.check_out_date>:through or d.stay_status in ('EXPECTED','IN'))) "
            + "and b.total_price>0 "
            + "order by coalesce(b.lifecycle_next_retry_at,b.created_at), b.id limit :batch for update of b skip locked) "
            + "update bookings b set lifecycle_claim_token=:token, lifecycle_claim_until=:until, lifecycle_retry_count=b.lifecycle_retry_count+1 "
            + "from c where b.id=c.id returning b.id as id, b.lifecycle_retry_count as attempt", nativeQuery = true)
    List<LifecycleClaim> claimCompletable(@Param("now") Instant now, @Param("through") LocalDate through, @Param("until") Instant until,
                                          @Param("token") UUID token, @Param("maxAttempts") int maxAttempts, @Param("batch") int batch);

    /** Failure: release the lease, schedule retry, and quarantine when {@code quarantinedAt} is non-null. No-op if the claim was lost. */
    @Transactional
    @Modifying
    @Query(value = "update bookings set lifecycle_claim_token=null, lifecycle_claim_until=null, lifecycle_next_retry_at=:next, "
            + "lifecycle_last_error=:error, lifecycle_quarantined_at=:quarantinedAt where id=:id and lifecycle_claim_token=:token", nativeQuery = true)
    int recordLifecycleFailure(@Param("id") UUID id, @Param("token") UUID token, @Param("next") Instant next,
                               @Param("error") String error, @Param("quarantinedAt") Instant quarantinedAt);

    /** Lost eligibility: release the lease and give the attempt back (no retry-count increment). */
    @Transactional
    @Modifying
    @Query(value = "update bookings set lifecycle_claim_token=null, lifecycle_claim_until=null, "
            + "lifecycle_retry_count=greatest(lifecycle_retry_count-1,0) where id=:id and lifecycle_claim_token=:token", nativeQuery = true)
    int releaseLifecycleClaim(@Param("id") UUID id, @Param("token") UUID token);

    // ---- admin ----
    @Query("select b from Booking b where b.lifecycleQuarantinedAt is not null order by b.lifecycleQuarantinedAt desc, b.id desc")
    Page<Booking> findQuarantined(Pageable pageable);

    @Transactional
    @Modifying
    @Query(value = "update bookings set lifecycle_retry_count=0, lifecycle_next_retry_at=null, lifecycle_last_error=null, "
            + "lifecycle_quarantined_at=null, lifecycle_claim_token=null, lifecycle_claim_until=null "
            + "where id=:id and lifecycle_quarantined_at is not null", nativeQuery = true)
    int requeueQuarantined(@Param("id") UUID id);
}
