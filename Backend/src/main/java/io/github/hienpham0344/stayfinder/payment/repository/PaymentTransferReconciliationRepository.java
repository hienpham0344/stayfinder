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

public interface PaymentTransferReconciliationRepository extends JpaRepository<PaymentTransferReconciliation,UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from PaymentTransferReconciliation r where r.transferId=:id")
    Optional<PaymentTransferReconciliation> findForUpdate(@Param("id") UUID id);

    /** Locks projections in ascending UUID order (canonical order). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from PaymentTransferReconciliation r where r.transferId in :ids order by r.transferId asc")
    List<PaymentTransferReconciliation> lockAllOrdered(@Param("ids") Collection<UUID> ids);

    boolean existsByDuplicateOf(UUID duplicateOf);

    @Modifying
    @Query(value="insert into payment_transfer_reconciliation(transfer_id,disposition,identity_verified,identity_conflict,applied_amount,attempt_count,next_attempt_at,updated_at) "
            + "values (:id,'RECORDED',:verified,false,0,0,:now,:now) on conflict (transfer_id) do nothing",nativeQuery=true)
    int insertRecorded(@Param("id") UUID id,@Param("verified") boolean verified,@Param("now") Instant now);

    @Query("select r.transferId from PaymentTransferReconciliation r where r.disposition='RECORDED' and r.nextAttemptAt<=:now order by r.nextAttemptAt asc, r.transferId asc")
    List<UUID> findDueIds(@Param("now") Instant now,Pageable pageable);

    @Query("select r from PaymentTransferReconciliation r where r.matchedPaymentId=:paymentId and r.disposition='APPLIED'")
    Optional<PaymentTransferReconciliation> findAppliedByMatchedPaymentId(@Param("paymentId") UUID paymentId);
}
