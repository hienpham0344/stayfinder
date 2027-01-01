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

public interface PaymentRefundRepository extends JpaRepository<PaymentRefund,UUID> {
    Optional<PaymentRefund> findByAnomalyId(UUID anomalyId);
    boolean existsByRefundReference(String refundReference);
    @Query("select r from PaymentRefund r where (:status is null or r.status=:status)")
    Page<PaymentRefund> search(@Param("status") String status,Pageable pageable);

    @Query("select coalesce(sum(r.amount), 0) from PaymentRefund r, PaymentAnomaly a where r.anomalyId=a.id and a.paymentId=:paymentId and r.status='SUCCEEDED'")
    BigDecimal sumSucceededByPaymentId(@Param("paymentId") UUID paymentId);
}
