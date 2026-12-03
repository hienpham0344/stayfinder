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

/** Append-only case audit event. */
@Entity @Table(name="payment_case_events")
@Getter @Setter @NoArgsConstructor
public class PaymentCaseEvent {
    @Id @GeneratedValue(strategy=GenerationType.UUID) private UUID id;
    @Column(name="transfer_id",nullable=false) private UUID transferId;
    @Column(name="anomaly_id") private UUID anomalyId;
    @Column(name="refund_id") private UUID refundId;
    @Column(name="actor_id") private UUID actorId;
    @Column(length=48,nullable=false) private String action;
    @Column(name="previous_status",length=24) private String previousStatus;
    @Column(name="new_status",length=24) private String newStatus;
    @Column(name="resolution_note",length=1000) private String resolutionNote;
    @Column(name="evidence_reference",length=255) private String evidenceReference;
    @Column(name="related_transfer_id") private UUID relatedTransferId;
    @Column(name="payment_id") private UUID paymentId;
    @Column(name="refund_reference",length=128) private String refundReference;
    @Column(name="request_id") private UUID requestId;
    @Column(name="request_hash",length=64) private String requestHash;
    @Column(name="created_at",nullable=false) private Instant createdAt;
}
