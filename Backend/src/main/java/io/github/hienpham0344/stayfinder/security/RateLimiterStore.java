package io.github.hienpham0344.stayfinder.security;

import java.time.Duration;

/** Atomic fixed-window counter seam; swap the implementation (e.g. Redis) without touching callers. */
public interface RateLimiterStore {
    Decision consume(String key, int limit, Duration window);

    record Decision(boolean allowed, Duration retryAfter) { }
}
