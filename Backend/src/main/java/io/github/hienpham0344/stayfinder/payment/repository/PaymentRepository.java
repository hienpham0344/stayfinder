package io.github.hienpham0344.stayfinder.payment.repository;

import io.github.hienpham0344.stayfinder.common.enums.PaymentStatus;
import io.github.hienpham0344.stayfinder.payment.entity.Payment;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PaymentRepository extends JpaRepository<Payment, UUID> {
    @Query("select p.bookingId from Payment p where p.id=:id")
    Optional<UUID> findBookingIdById(@Param("id") UUID id);
    List<Payment> findByBookingId(UUID bookingId);
    Page<Payment> findByBookingId(UUID bookingId, Pageable pageable);
    Optional<Payment> findByTransactionId(String transactionId);

    @Query("select p from Payment p where p.bookingId=:bookingId and p.status=:status order by p.createdAt desc, p.id desc")
    List<Payment> findByBookingIdAndStatus(@Param("bookingId") UUID bookingId, @Param("status") PaymentStatus status, Pageable pageable);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Payment p where p.id=:id")
    Optional<Payment> findForUpdate(@Param("id") UUID id);
}
