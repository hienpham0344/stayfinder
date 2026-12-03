package io.github.hienpham0344.stayfinder.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Ticker;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicReference;

/** Per-instance in-memory store. Window length is fixed per store; entries expire after it. */
public class CaffeineRateLimiterStore implements RateLimiterStore {
    private final Cache<String, Window> windows;
    private final Ticker ticker;

    public CaffeineRateLimiterStore(Duration maxWindow, long capacity) {
        this(maxWindow, capacity, Ticker.systemTicker());
    }

    CaffeineRateLimiterStore(Duration maxWindow, long capacity, Ticker ticker) {
        if (maxWindow.isZero() || maxWindow.isNegative() || capacity < 1) {
            throw new IllegalArgumentException("Rate limit configuration must be positive");
        }
        this.ticker = ticker;
        this.windows = Caffeine.newBuilder().maximumSize(capacity).expireAfterWrite(maxWindow)
                .ticker(ticker).build();
    }

    @Override
    public Decision consume(String key, int limit, Duration window) {
        long windowNanos = window.toNanos();
        long now = ticker.read();
        AtomicReference<Decision> result = new AtomicReference<>();
        windows.asMap().compute(key, (ignored, previous) -> {
            Window current = previous == null || now - previous.startedAt() >= windowNanos
                    ? new Window(now, 0) : previous;
            if (current.count() < limit) {
                result.set(new Decision(true, Duration.ZERO));
                return new Window(current.startedAt(), current.count() + 1);
            }
            result.set(new Decision(false, Duration.ofNanos(Math.max(0, windowNanos - (now - current.startedAt())))));
            return current;
        });
        return result.get();
    }

    private record Window(long startedAt, long count) { }
}
