package io.github.hienpham0344.stayfinder.payment.entity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** Immutable provider money-in fact (append-only; native insert on conflict is used by the intake service). */
@Entity @Table(name="payment_incoming_transfers")
@Getter @Setter @NoArgsConstructor
public class PaymentIncomingTransfer {
    @Id private UUID id;
    @Column(length=24,nullable=false) private String provider;
    @Column(name="provider_scope",length=100,nullable=false) private String providerScope;
    @Column(name="provider_tx_id",length=128,nullable=false) private String providerTxId;
    @Column(name="source_tx_id",length=128,nullable=false) private String sourceTxId;
    @Column(name="payment_code",length=255) private String paymentCode;
    @Column(name="reference_code",length=255) private String referenceCode;
    @Column(name="bank_brand",length=80) private String bankBrand;
    @Column(name="account_number",length=100) private String accountNumber;
    @Column(name="sub_account",length=255) private String subAccount;
    @Column(precision=19,scale=0,nullable=false) private BigDecimal amount;
    @Column(length=3,nullable=false) private String currency;
    @Column(name="transfer_type",length=8,nullable=false) private String transferType;
    @Column(name="occurred_at") private Instant occurredAt;
    @Column(length=24,nullable=false) private String source;
    @Column(name="payload_hash",length=64,nullable=false) private String payloadHash;
    @Column(name="created_at",nullable=false) private Instant createdAt;
}
