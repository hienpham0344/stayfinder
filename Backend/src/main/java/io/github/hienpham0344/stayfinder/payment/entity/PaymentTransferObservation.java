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

@Entity @Table(name="payment_transfer_observations")
@Getter @Setter @NoArgsConstructor
public class PaymentTransferObservation {
    @Id private UUID id;
    @Column(name="transfer_id",nullable=false) private UUID transferId;
    @Column(length=24,nullable=false) private String provider;
    @Column(name="provider_scope",length=100,nullable=false) private String providerScope;
    @Column(length=24,nullable=false) private String source;
    @Column(name="source_tx_id",length=128,nullable=false) private String sourceTxId;
    @Column(name="payload_hash",length=64,nullable=false) private String payloadHash;
    @JdbcTypeCode(SqlTypes.JSON) @Column(name="facts_json",nullable=false,columnDefinition="jsonb") private String factsJson;
    @Column(name="identity_conflict",nullable=false) private boolean identityConflict;
    @Column(name="created_at",nullable=false) private Instant createdAt;
}
