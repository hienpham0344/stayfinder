package io.github.hienpham0344.stayfinder.booking;

import io.github.hienpham0344.stayfinder.booking.repository.BookingRepository;
import io.github.hienpham0344.stayfinder.booking.repository.LifecycleClaim;
import io.github.hienpham0344.stayfinder.booking.service.*;
import io.github.hienpham0344.stayfinder.common.scheduling.JobRetryPolicy;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import java.time.*;
import java.util.*;
import java.util.stream.IntStream;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class BookingLifecycleSchedulerTest {
    private final Instant now=Instant.parse("2030-06-01T05:00:00Z");
    private final BookingRepository bookings=mock(BookingRepository.class);
    private final BookingLifecycleService lifecycle=mock(BookingLifecycleService.class);
    private final BookingPolicy policy=new BookingPolicy(Clock.fixed(now,ZoneOffset.UTC),15,"Asia/Ho_Chi_Minh","12:00");
    private final BookingLifecycleScheduler scheduler=new BookingLifecycleScheduler(bookings,lifecycle,policy);

    private static LifecycleClaim claim(UUID id,int attempt) {
        return new LifecycleClaim() { public UUID getId() { return id; } public Integer getAttempt() { return attempt; } };
    }
    @Test void failedBookingDoesNotBlockOtherBookingsInBatchAndIsBackedOff() {
        UUID first=UUID.randomUUID(),second=UUID.randomUUID();
        when(bookings.claimCompletable(any(),any(),any(),any(),anyInt(),anyInt())).thenReturn(List.of(claim(first,2),claim(second,1)));
        when(lifecycle.complete(eq(second),any())).thenReturn(true);
        doThrow(new IllegalStateException("must not be persisted")).when(lifecycle).complete(eq(first),any());
        scheduler.tick();
        verify(lifecycle).complete(eq(second),any());
        ArgumentCaptor<String> err=ArgumentCaptor.forClass(String.class);
        verify(bookings).recordLifecycleFailure(eq(first),any(),eq(now.plus(Duration.ofMinutes(2))),err.capture(),isNull());
        assertEquals("IllegalStateException",err.getValue());
        verify(bookings,never()).releaseLifecycleClaim(eq(second),any());
    }
    @Test void morePoisonRowsThanBatchNeverStarveHealthyRows() {
        List<LifecycleClaim> batch=new ArrayList<>(IntStream.range(0,100).mapToObj(i -> claim(UUID.randomUUID(),3)).toList());
        UUID healthy=UUID.randomUUID();
        batch.forEach(c -> doThrow(new RuntimeException("poison")).when(lifecycle).expire(eq(c.getId()),any()));
        when(bookings.claimExpiredPending(any(),any(),any(),eq(8),eq(100))).thenReturn(batch).thenReturn(List.of(claim(healthy,1)));
        when(lifecycle.expire(eq(healthy),any())).thenReturn(true);
        scheduler.tick();scheduler.tick(); // second tick: poison rows are leased/backed off in DB, healthy row is claimed
        verify(bookings,times(100)).recordLifecycleFailure(any(),any(),any(),anyString(),isNull());
        verify(lifecycle).expire(eq(healthy),any());
    }
    @Test void failureOnEighthAttemptQuarantines() {
        UUID id=UUID.randomUUID();
        when(bookings.claimExpiredPending(any(),any(),any(),anyInt(),anyInt())).thenReturn(List.of(claim(id,8)));
        doThrow(new RuntimeException("x")).when(lifecycle).expire(eq(id),any());
        scheduler.tick();
        verify(bookings).recordLifecycleFailure(eq(id),any(),any(),anyString(),eq(now));
    }
    @Test void lostEligibilityReleasesClaimWithoutRecordingFailure() {
        UUID id=UUID.randomUUID();
        when(bookings.claimExpiredPending(any(),any(),any(),anyInt(),anyInt())).thenReturn(List.of(claim(id,1)));
        when(lifecycle.expire(eq(id),any())).thenReturn(false);
        scheduler.tick();
        verify(bookings).releaseLifecycleClaim(eq(id),any());
        verify(bookings,never()).recordLifecycleFailure(any(),any(),any(),any(),any());
    }
    @Test void everyTickQuarantinesExpiredFinalLeasesBeforeClaiming() {
        scheduler.tick();
        var order=inOrder(bookings);
        order.verify(bookings).quarantineExhaustedLeases(now,JobRetryPolicy.MAX_ATTEMPTS);
        order.verify(bookings).claimExpiredPending(eq(now),eq(now.plus(JobRetryPolicy.LEASE)),any(),eq(8),eq(100));
    }
    @Test void retryPolicyBackoffAndSanitizing() {
        assertEquals(Duration.ofMinutes(1),JobRetryPolicy.backoff(1));
        assertEquals(Duration.ofMinutes(4),JobRetryPolicy.backoff(3));
        assertTrue(JobRetryPolicy.exhausted(8));assertFalse(JobRetryPolicy.exhausted(7));
        assertEquals(64,JobRetryPolicy.sanitize("a b".repeat(100)).length());
        assertEquals("a_b",JobRetryPolicy.sanitize("a b"));
    }
}
