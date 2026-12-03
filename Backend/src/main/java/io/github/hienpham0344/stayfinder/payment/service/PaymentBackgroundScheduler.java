package io.github.hienpham0344.stayfinder.payment.service;

import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class PaymentBackgroundScheduler {
    private static final Logger log = LoggerFactory.getLogger(PaymentBackgroundScheduler.class);
    private static final int RETRY_BATCH = 100;

    private final IncomingTransferApplicationCoordinator coordinator;
    private final PaymentReconciliationService reconciliation;
    private final boolean reconciliationEnabled;

    public PaymentBackgroundScheduler(IncomingTransferApplicationCoordinator coordinator,
            PaymentReconciliationService reconciliation,
            @Value("${stayfinder.payment.reconciliation.enabled:false}") boolean reconciliationEnabled) {
        this.coordinator = coordinator;
        this.reconciliation = reconciliation;
        this.reconciliationEnabled = reconciliationEnabled;
    }

    @Scheduled(fixedDelayString = "${stayfinder.payment.transfer-retry-delay-ms:30000}")
    public void retryTransfers() {
        try {
            int n = coordinator.retryDue(RETRY_BATCH);
            if (n > 0) log.info("Retried {} due incoming transfers", n);
        } catch (RuntimeException e) {
            log.warn("Incoming transfer retry failed", e);
        }
    }

    @Scheduled(fixedDelayString = "${stayfinder.payment.reconciliation.poll-delay-ms:60000}")
    public void pollReconciliation() {
        if (!reconciliationEnabled) return;
        try {
            reconciliation.runNext();
        } catch (BusinessException e) {
            log.info("Payment reconciliation skipped: {}", e.getErrorCode());
        } catch (RuntimeException e) {
            log.warn("Payment reconciliation poll failed", e);
        }
    }
}
