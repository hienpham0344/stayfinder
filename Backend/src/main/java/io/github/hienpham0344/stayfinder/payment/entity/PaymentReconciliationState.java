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

@Entity @Table(name="payment_reconciliation_state")
@Getter @Setter @NoArgsConstructor
public class PaymentReconciliationState {
    @Id @Column(name="provider_scope",length=100) private String providerScope;
    @Column(name="watermark_at",nullable=false) private Instant watermarkAt;
    @Column(name="lease_owner") private UUID leaseOwner;
    @Column(name="lease_until") private Instant leaseUntil;
    @Column(nullable=false) private long fence;
    @Column(name="failure_count",nullable=false) private int failureCount;
    @Column(name="next_attempt_at",nullable=false) private Instant nextAttemptAt;
    @Column(name="next_request_at",nullable=false) private Instant nextRequestAt;
}
