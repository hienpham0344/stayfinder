package io.github.hienpham0344.stayfinder.payment.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "stayfinder.scheduling.enabled", havingValue = "true", matchIfMissing = true)
public class PaymentBackgroundScheduler {
    private static final Logger log = LoggerFactory.getLogger(PaymentBackgroundScheduler.class);
    private static final int RETRY_BATCH = 100;

    private final IncomingTransferApplicationCoordinator coordinator;

    public PaymentBackgroundScheduler(IncomingTransferApplicationCoordinator coordinator) {
        this.coordinator = coordinator;
    }

    @Scheduled(fixedDelayString = "${stayfinder.payment.reconciliation.transfer-retry-delay-ms:30000}")
    public void retryTransfers() {
        try {
            int n = coordinator.retryDue(RETRY_BATCH);
            if (n > 0) log.info("Retried {} due incoming transfers", n);
        } catch (RuntimeException e) {
            log.warn("Incoming transfer retry failed", e);
        }
    }
}
