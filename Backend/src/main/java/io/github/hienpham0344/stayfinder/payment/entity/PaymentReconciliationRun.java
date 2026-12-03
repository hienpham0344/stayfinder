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

@Entity @Table(name="payment_reconciliation_runs")
@Getter @Setter @NoArgsConstructor
public class PaymentReconciliationRun {
    public static final String QUEUED="QUEUED", RUNNING="RUNNING", SUCCEEDED="SUCCEEDED", FAILED="FAILED";
    @Id @GeneratedValue(strategy=GenerationType.UUID) private UUID id;
    @Column(name="provider_scope",length=100,nullable=false) private String providerScope;
    @Column(name="requested_by") private UUID requestedBy;
    @Column(name="request_hash",length=64) private String requestHash;
    @Column(length=12,nullable=false) private String status;
    @Column(name="window_from",nullable=false) private Instant windowFrom;
    @Column(name="window_to",nullable=false) private Instant windowTo;
    @Column(name="advances_watermark",nullable=false) private boolean advancesWatermark;
    @Column(name="run_fence") private Long runFence;
    @Column(name="seen_count",nullable=false) private int seenCount;
    @Column(name="last_error_code",length=64) private String lastErrorCode;
    @Column(name="created_at",nullable=false) private Instant createdAt;
    @Column(name="finished_at") private Instant finishedAt;
}
