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

/** Mutable processing projection of an incoming transfer. */
@Entity @Table(name="payment_transfer_reconciliation")
@Getter @Setter @NoArgsConstructor
public class PaymentTransferReconciliation {
    public static final String RECORDED="RECORDED", APPLIED="APPLIED", EXCEPTION="EXCEPTION", DUPLICATE="DUPLICATE";
    @Id @Column(name="transfer_id") private UUID transferId;
    @Column(length=16,nullable=false) private String disposition;
    @Column(name="identity_verified",nullable=false) private boolean identityVerified;
    @Column(name="identity_conflict",nullable=false) private boolean identityConflict;
    @Column(name="matched_payment_id") private UUID matchedPaymentId;
    @Column(name="applied_amount",precision=19,scale=0,nullable=false) private BigDecimal appliedAmount=BigDecimal.ZERO;
    @Column(name="duplicate_of") private UUID duplicateOf;
    @Column(name="attempt_count",nullable=false) private int attemptCount;
    @Column(name="next_attempt_at",nullable=false) private Instant nextAttemptAt;
    @Column(name="updated_at",nullable=false) private Instant updatedAt;
}
