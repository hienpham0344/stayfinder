package io.github.hienpham0344.stayfinder.rewards.service;

import io.github.hienpham0344.stayfinder.common.scheduling.JobRetryPolicy;
import io.github.hienpham0344.stayfinder.rewards.repository.BookingRewardOutboxRepository;
import io.github.hienpham0344.stayfinder.rewards.repository.RewardOutboxClaim;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

/** Credits rewards for COMPLETED bookings from the outbox with SKIP LOCKED leases, backoff and quarantine. */
@Component
@ConditionalOnProperty(name="stayfinder.scheduling.enabled", havingValue="true", matchIfMissing=true)
public class BookingRewardOutboxScheduler {
    private static final org.slf4j.Logger log=org.slf4j.LoggerFactory.getLogger(BookingRewardOutboxScheduler.class);
    private final BookingRewardOutboxRepository outbox;
    private final RewardsService rewards;
    private final Clock clock;
    public BookingRewardOutboxScheduler(BookingRewardOutboxRepository outbox, RewardsService rewards, Clock clock) {
        this.outbox=outbox; this.rewards=rewards; this.clock=clock;
    }
    @Scheduled(fixedDelayString="${stayfinder.rewards.outbox-delay-ms:30000}")
    public void tick() {
        Instant now=clock.instant();
        int quarantined=outbox.quarantineExhaustedLeases(now,JobRetryPolicy.MAX_ATTEMPTS);
        if (quarantined>0) log.error("Reward outbox quarantined rows with expired final lease: count={}",quarantined);
        UUID token=UUID.randomUUID();
        for (RewardOutboxClaim claim : outbox.claim(now,JobRetryPolicy.leaseUntil(now),token,JobRetryPolicy.MAX_ATTEMPTS,JobRetryPolicy.BATCH_SIZE)) {
            UUID id=claim.getBookingId(); int attempt=claim.getAttempt()==null?1:claim.getAttempt();
            try {
                if (!rewards.creditOutbox(id,token)) outbox.releaseClaim(id,token);
            } catch (RuntimeException failure) {
                Instant failedAt=clock.instant();
                boolean permanent=failure instanceof RewardsService.NonRetryableRewardException;
                boolean quarantine=permanent||JobRetryPolicy.exhausted(attempt);
                try {
                    outbox.recordFailure(id,token,JobRetryPolicy.nextRetryAt(failedAt,attempt),
                            permanent?((RewardsService.NonRetryableRewardException)failure).code():JobRetryPolicy.errorCode(failure),quarantine?failedAt:null);
                } catch (RuntimeException recordFailure) {
                    log.error("Reward outbox failure bookkeeping failed: bookingId={}, errorType={}",id,recordFailure.getClass().getSimpleName());
                }
                log.error("Reward outbox failed: bookingId={}, attempt={}, quarantined={}, errorType={}",id,attempt,quarantine,failure.getClass().getSimpleName());
            }
        }
    }
}
