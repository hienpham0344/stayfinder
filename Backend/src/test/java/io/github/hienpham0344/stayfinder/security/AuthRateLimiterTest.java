package io.github.hienpham0344.stayfinder.security;

import com.github.benmanes.caffeine.cache.Ticker;
import io.github.hienpham0344.stayfinder.common.exception.RateLimitExceededException;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;

class AuthRateLimiterTest {
    private final AtomicLong nanos = new AtomicLong();
    private final Duration window = Duration.ofMinutes(15);
    private final Ticker ticker = nanos::get;
    private final AuthRateLimiter limiter = new AuthRateLimiter(3, 2, 2, window,
            new CaffeineRateLimiterStore(window, 100, ticker));

    @Test
    void pairLimitIsScopedToNetworkSoAttackerCannotLockOutVictimElsewhere() {
        limiter.checkLoginPair("10.0.0.1", "USER@example.com");
        limiter.checkLoginPair("10.0.0.1", " user@example.com ");
        assertThrows(RateLimitExceededException.class, () -> limiter.checkLoginPair("10.0.0.1", "user@example.com"));
        assertDoesNotThrow(() -> limiter.checkLoginPair("10.0.0.2", "user@example.com"));
    }

    @Test
    void windowResetsAndRetryAfterReflectsRemainingTime() {
        limiter.checkRegisterIp("1.1.1.1");
        limiter.checkRegisterIp("1.1.1.1");
        nanos.addAndGet(Duration.ofMinutes(5).toNanos());
        RateLimitExceededException ex = assertThrows(RateLimitExceededException.class,
                () -> limiter.checkRegisterIp("1.1.1.1"));
        assertEquals(Duration.ofMinutes(10), ex.getRetryAfter());
        assertEquals(600, ex.retryAfterSeconds());
        nanos.addAndGet(Duration.ofMinutes(10).toNanos());
        assertDoesNotThrow(() -> limiter.checkRegisterIp("1.1.1.1"));
    }

    @Test
    void ipv6AddressesInSameSlash64ShareABucket() {
        limiter.checkRegisterIp("2001:db8:1:2::1");
        limiter.checkRegisterIp("2001:db8:1:2::ffff");
        assertThrows(RateLimitExceededException.class, () -> limiter.checkRegisterIp("2001:db8:1:2:aaaa::1"));
        assertDoesNotThrow(() -> limiter.checkRegisterIp("2001:db8:1:3::1"));
    }

    @Test
    void limitIsAtomicUnderParallelRequests() {
        long successes = IntStream.range(0, 30).parallel().filter(ignored -> {
            try {
                limiter.checkLoginIp("127.0.0.1");
                return true;
            } catch (RateLimitExceededException exception) {
                return false;
            }
        }).count();
        assertEquals(3, successes);
    }
}
