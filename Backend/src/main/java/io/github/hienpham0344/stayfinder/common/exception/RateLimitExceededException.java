package io.github.hienpham0344.stayfinder.common.exception;

import lombok.Getter;

import java.time.Duration;

@Getter
public class RateLimitExceededException extends BusinessException {
    private final Duration retryAfter;

    public RateLimitExceededException(Duration retryAfter) {
        super(ErrorCode.TOO_MANY_REQUESTS);
        this.retryAfter = retryAfter == null || retryAfter.isNegative() ? Duration.ZERO : retryAfter;
    }

    /** Whole seconds for the Retry-After header; never below 1. */
    public long retryAfterSeconds() {
        long seconds = (retryAfter.toMillis() + 999) / 1000;
        return Math.max(1, seconds);
    }
}
