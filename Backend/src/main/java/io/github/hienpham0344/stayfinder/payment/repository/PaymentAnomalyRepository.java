package io.github.hienpham0344.stayfinder.payment.repository;
import io.github.hienpham0344.stayfinder.payment.entity.*;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

public interface PaymentAnomalyRepository extends JpaRepository<PaymentAnomaly,UUID> {
    @Modifying
    @Query(value="insert into payment_anomalies(id,payment_id,booking_id,transaction_id,reason,amount,created_at) "
            + "values (:id,:paymentId,:bookingId,:transactionId,:reason,:amount,:createdAt) on conflict (id) do nothing",nativeQuery=true)
    int insertOnce(@Param("id") UUID id,@Param("paymentId") UUID paymentId,@Param("bookingId") UUID bookingId,
                   @Param("transactionId") String transactionId,@Param("reason") String reason,
                   @Param("amount") BigDecimal amount,@Param("createdAt") Instant createdAt);

    Optional<PaymentAnomaly> findByTransferId(UUID transferId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from PaymentAnomaly a where a.id=:id")
    Optional<PaymentAnomaly> findForUpdate(@Param("id") UUID id);

    @Query("select a from PaymentAnomaly a where a.transferId is not null and (:status is null or a.caseStatus=:status) "
            + "and (:reason is null or a.caseReason=:reason) and (:bookingId is null or a.bookingId=:bookingId)")
    Page<PaymentAnomaly> searchCases(@Param("status") String status,@Param("reason") String reason,
                                     @Param("bookingId") UUID bookingId,Pageable pageable);
}
