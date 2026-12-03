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

public interface PaymentTransferObservationRepository extends JpaRepository<PaymentTransferObservation,UUID> {
    @Modifying
    @Query(value="insert into payment_transfer_observations(id,transfer_id,provider,provider_scope,source,source_tx_id,payload_hash,facts_json,identity_conflict,created_at) "
            + "values (:id,:transferId,:provider,:scope,:source,:sourceTxId,:payloadHash,cast(:factsJson as jsonb),:conflict,:createdAt) "
            + "on conflict (provider,provider_scope,source,source_tx_id,payload_hash) do nothing",nativeQuery=true)
    int insertOnce(@Param("id") UUID id,@Param("transferId") UUID transferId,@Param("provider") String provider,@Param("scope") String scope,
                   @Param("source") String source,@Param("sourceTxId") String sourceTxId,@Param("payloadHash") String payloadHash,
                   @Param("factsJson") String factsJson,@Param("conflict") boolean conflict,@Param("createdAt") Instant createdAt);
    List<PaymentTransferObservation> findByTransferIdOrderByCreatedAtDescIdDesc(UUID transferId);
}
