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

public interface PaymentReconciliationStateRepository extends JpaRepository<PaymentReconciliationState,String> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from PaymentReconciliationState s where s.providerScope=:scope")
    Optional<PaymentReconciliationState> findForUpdate(@Param("scope") String scope);

    @Modifying
    @Query(value="insert into payment_reconciliation_state(provider_scope,watermark_at,fence,failure_count,next_attempt_at,next_request_at) "
            + "values (:scope,:now,0,0,:now,:now) on conflict (provider_scope) do nothing",nativeQuery=true)
    int insertOnce(@Param("scope") String scope,@Param("now") Instant now);
}
