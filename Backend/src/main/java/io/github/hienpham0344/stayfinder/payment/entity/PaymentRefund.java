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

@Entity @Table(name="payment_refunds")
@Getter @Setter @NoArgsConstructor
public class PaymentRefund {
    public static final String REQUESTED="REQUESTED", APPROVED="APPROVED",
            TRANSFER_RECORDED="TRANSFER_RECORDED", SUCCEEDED="SUCCEEDED", FAILED="FAILED";
    @Id @GeneratedValue(strategy=GenerationType.UUID) private UUID id;
    @Column(name="anomaly_id",nullable=false) private UUID anomalyId;
    @Column(precision=19,scale=0,nullable=false) private BigDecimal amount;
    @Column(length=24,nullable=false) private String status;
    @Column(name="requested_by",nullable=false) private UUID requestedBy;
    @Column(name="refund_reference",length=128) private String refundReference;
    @Column(name="settled_at") private Instant settledAt;
    @Version @Column(nullable=false) private Long version;
    @Column(name="created_at",nullable=false) private Instant createdAt;
    @Column(name="updated_at",nullable=false) private Instant updatedAt;
}
