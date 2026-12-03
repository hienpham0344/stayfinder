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

public interface PaymentReconciliationRunRepository extends JpaRepository<PaymentReconciliationRun,UUID> {
    Optional<PaymentReconciliationRun> findFirstByProviderScopeAndStatusIn(String scope,Collection<String> statuses);
}
