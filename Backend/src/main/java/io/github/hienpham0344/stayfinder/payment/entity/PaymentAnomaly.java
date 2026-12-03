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

/** Legacy anomaly row and, when transferId is set, an incoming-transfer refund/exception case. */
@Entity @Table(name="payment_anomalies", uniqueConstraints=@UniqueConstraint(columnNames={"transaction_id","payment_id","reason"}))
@Getter @Setter @NoArgsConstructor
public class PaymentAnomaly {
    public static final String OPEN="OPEN", REFUND_PENDING="REFUND_PENDING", REFUNDED="REFUNDED",
            APPLIED_TO_PAYMENT="APPLIED_TO_PAYMENT", RESOLVED_MANUAL="RESOLVED_MANUAL", DISMISSED="DISMISSED",
            LEGACY_REVIEW="LEGACY_REVIEW";
    @Id @GeneratedValue(strategy=GenerationType.UUID) private UUID id;
    @Column(name="payment_id") private UUID paymentId;
    @Column(name="booking_id") private UUID bookingId;
    @Column(name="transaction_id",length=255) private String transactionId;
    @Column(length=64,nullable=false) private String reason;
    @Column(precision=19,scale=0) private BigDecimal amount;
    @Column(name="created_at",nullable=false) private Instant createdAt;
    @Column(name="transfer_id") private UUID transferId;
    @Column(name="case_reason",length=48) private String caseReason;
    @Column(name="case_status",length=24,nullable=false) private String caseStatus=LEGACY_REVIEW;
    @Column(name="refund_due_amount",precision=19,scale=0) private BigDecimal refundDueAmount;
    @Version @Column(nullable=false) private Long version;
}
