package io.github.hienpham0344.stayfinder.booking.service;

import io.github.hienpham0344.stayfinder.booking.repository.BookingRepository;
import io.github.hienpham0344.stayfinder.booking.repository.LifecycleClaim;
import io.github.hienpham0344.stayfinder.common.scheduling.JobRetryPolicy;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.function.Predicate;

/**
 * Starvation-free lifecycle worker: rows are leased with FOR UPDATE SKIP LOCKED, failing rows back off exponentially
 * and are quarantined after {@link JobRetryPolicy#MAX_ATTEMPTS}, so poison rows can never occupy the head of a batch.
 */
@Component
@ConditionalOnProperty(name="stayfinder.scheduling.enabled", havingValue="true", matchIfMissing=true)
public class BookingLifecycleScheduler {
    private static final org.slf4j.Logger log=org.slf4j.LoggerFactory.getLogger(BookingLifecycleScheduler.class);
    private final BookingRepository bookings;
    private final BookingLifecycleService lifecycle;
    private final BookingPolicy policy;
    public BookingLifecycleScheduler(BookingRepository bookings, BookingLifecycleService lifecycle, BookingPolicy policy) {
        this.bookings=bookings; this.lifecycle=lifecycle; this.policy=policy;
    }
    @Scheduled(fixedDelayString="${stayfinder.booking.lifecycle-delay-ms:60000}")
    public void tick() {
        Instant now=policy.now();
        bookings.expireChangePayments(now, JobRetryPolicy.BATCH_SIZE);
        int quarantined=bookings.quarantineExhaustedLeases(now,JobRetryPolicy.MAX_ATTEMPTS);
        if (quarantined>0) log.error("Booking lifecycle quarantined rows with expired final lease: count={}",quarantined);
        UUID token=UUID.randomUUID();
        Instant until=JobRetryPolicy.leaseUntil(now);
        run(bookings.claimExpiredPending(now,until,token,JobRetryPolicy.MAX_ATTEMPTS,JobRetryPolicy.BATCH_SIZE),token,"expire",id -> lifecycle.expire(id, token));
        run(bookings.claimCompletable(now,policy.completedThrough(),until,token,JobRetryPolicy.MAX_ATTEMPTS,JobRetryPolicy.BATCH_SIZE),token,"complete",id -> lifecycle.complete(id, token));
    }
    private void run(List<LifecycleClaim> claims,UUID token,String operation,Predicate<UUID> action) {
        for (LifecycleClaim claim : claims) {
            UUID id=claim.getId(); int attempt=claim.getAttempt()==null?1:claim.getAttempt();
            try {
                // Success changes status (DB trigger clears lease/retry state); false means eligibility was lost.
                if (!action.test(id)) bookings.releaseLifecycleClaim(id,token);
            } catch (RuntimeException failure) {
                Instant failedAt=policy.now();
                boolean quarantine=JobRetryPolicy.exhausted(attempt);
                try {
                    bookings.recordLifecycleFailure(id,token,JobRetryPolicy.nextRetryAt(failedAt,attempt),JobRetryPolicy.errorCode(failure),quarantine?failedAt:null);
                } catch (RuntimeException recordFailure) {
                    // Lease expiry will make the row retryable (or quarantined by quarantineExhaustedLeases).
                    log.error("Booking lifecycle failure bookkeeping failed: bookingId={}, errorType={}",id,recordFailure.getClass().getSimpleName());
                }
                log.error("Booking lifecycle failed: bookingId={}, operation={}, attempt={}, quarantined={}, errorType={}",id,operation,attempt,quarantine,failure.getClass().getSimpleName());
            }
        }
    }
}
