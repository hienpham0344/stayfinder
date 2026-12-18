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

public interface PaymentIncomingTransferRepository extends JpaRepository<PaymentIncomingTransfer,UUID> {
    Optional<PaymentIncomingTransfer> findByProviderAndProviderScopeAndProviderTxId(String provider,String scope,String txId);

    @Modifying
    @Query(value="insert into payment_incoming_transfers(id,provider,provider_scope,provider_tx_id,source_tx_id,payment_code,reference_code,"
            + "bank_brand,account_number,sub_account,amount,currency,transfer_type,occurred_at,source,payload_hash,created_at) "
            + "values (:id,:provider,:scope,:txId,:sourceTxId,:paymentCode,:referenceCode,:bankBrand,:accountNumber,:subAccount,:amount,"
            + "'VND','IN',:occurredAt,:source,:payloadHash,:createdAt) on conflict (provider,provider_scope,provider_tx_id) do nothing",nativeQuery=true)
    int insertOnce(@Param("id") UUID id,@Param("provider") String provider,@Param("scope") String scope,@Param("txId") String txId,
                   @Param("sourceTxId") String sourceTxId,@Param("paymentCode") String paymentCode,@Param("referenceCode") String referenceCode,
                   @Param("bankBrand") String bankBrand,@Param("accountNumber") String accountNumber,@Param("subAccount") String subAccount,
                   @Param("amount") BigDecimal amount,@Param("occurredAt") Instant occurredAt,@Param("source") String source,
                   @Param("payloadHash") String payloadHash,@Param("createdAt") Instant createdAt);

    @Query(value="select t, r from PaymentIncomingTransfer t left join PaymentTransferReconciliation r on r.transferId=t.id "
            + "where (:disposition is null or r.disposition=:disposition or (:disposition='OBSERVED_ONLY' and r is null)) "
            + "and (:paymentCode is null or t.paymentCode=:paymentCode) "
            + "order by t.createdAt desc, t.id desc",
            countQuery="select count(t) from PaymentIncomingTransfer t left join PaymentTransferReconciliation r on r.transferId=t.id "
            + "where (:disposition is null or r.disposition=:disposition or (:disposition='OBSERVED_ONLY' and r is null)) "
            + "and (:paymentCode is null or t.paymentCode=:paymentCode)")
    Page<Object[]> search(@Param("disposition") String disposition,@Param("paymentCode") String paymentCode,Pageable pageable);
}
