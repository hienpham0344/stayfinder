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

public interface PaymentCaseEventRepository extends JpaRepository<PaymentCaseEvent,UUID> {
    Optional<PaymentCaseEvent> findByRequestId(UUID requestId);
    boolean existsByTransferIdAndActionAndEvidenceReference(UUID transferId, String action, String evidenceReference);
    List<PaymentCaseEvent> findByAnomalyIdOrderByCreatedAtDescIdDesc(UUID anomalyId);
    List<PaymentCaseEvent> findTop200ByAnomalyIdOrderByCreatedAtDescIdDesc(UUID anomalyId);
    List<PaymentCaseEvent> findByTransferIdOrderByCreatedAtDescIdDesc(UUID transferId);
}
