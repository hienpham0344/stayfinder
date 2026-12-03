package io.github.hienpham0344.stayfinder.rewards;

import io.github.hienpham0344.stayfinder.rewards.repository.*;
import io.github.hienpham0344.stayfinder.rewards.service.*;
import org.junit.jupiter.api.Test;
import java.time.*;
import java.util.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class BookingRewardOutboxSchedulerTest {
    private final Instant now=Instant.parse("2030-06-01T05:00:00Z");
    private final BookingRewardOutboxRepository outbox=mock(BookingRewardOutboxRepository.class);
    private final RewardsService rewards=mock(RewardsService.class);
    private final BookingRewardOutboxScheduler scheduler=new BookingRewardOutboxScheduler(outbox,rewards,Clock.fixed(now,ZoneOffset.UTC));
    private static RewardOutboxClaim claim(UUID id,int attempt) {
        return new RewardOutboxClaim() { public UUID getBookingId() { return id; } public Integer getAttempt() { return attempt; } };
    }
    private void claims(RewardOutboxClaim... c) { when(outbox.claim(any(),any(),any(),eq(8),eq(100))).thenReturn(List.of(c)); }
    @Test void successfulCreditDoesNotTouchBookkeeping() {
        UUID id=UUID.randomUUID();claims(claim(id,1));when(rewards.creditOutbox(eq(id),any())).thenReturn(true);
        scheduler.tick();verify(outbox,never()).recordFailure(any(),any(),any(),any(),any());verify(outbox,never()).releaseClaim(any(),any());
    }
    @Test void transientFailureBacksOffWithoutBlockingOthers() {
        UUID bad=UUID.randomUUID(),good=UUID.randomUUID();claims(claim(bad,3),claim(good,1));
        when(rewards.creditOutbox(eq(bad),any())).thenThrow(new IllegalStateException("db"));when(rewards.creditOutbox(eq(good),any())).thenReturn(true);
        scheduler.tick();
        verify(outbox).recordFailure(eq(bad),any(),eq(now.plus(Duration.ofMinutes(4))),eq("IllegalStateException"),isNull());
        verify(rewards).creditOutbox(eq(good),any());
    }
    @Test void capBreachQuarantinesImmediately() {
        UUID id=UUID.randomUUID();claims(claim(id,1));
        when(rewards.creditOutbox(eq(id),any())).thenThrow(new RewardsService.NonRetryableRewardException("POINTS_CAP_EXCEEDED"));
        scheduler.tick();verify(outbox).recordFailure(eq(id),any(),any(),eq("POINTS_CAP_EXCEEDED"),eq(now));
    }
    @Test void eighthFailureQuarantinesAndLostLeaseReleases() {
        UUID a=UUID.randomUUID(),b=UUID.randomUUID();claims(claim(a,8),claim(b,2));
        when(rewards.creditOutbox(eq(a),any())).thenThrow(new RuntimeException("x"));when(rewards.creditOutbox(eq(b),any())).thenReturn(false);
        scheduler.tick();
        verify(outbox).recordFailure(eq(a),any(),any(),anyString(),eq(now));verify(outbox).releaseClaim(eq(b),any());
    }
    @Test void expiredFinalLeasesAreQuarantinedFirst() {
        scheduler.tick();verify(outbox).quarantineExhaustedLeases(now,8);
    }
}
