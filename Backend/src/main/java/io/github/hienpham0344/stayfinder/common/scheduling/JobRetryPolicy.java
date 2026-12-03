package io.github.hienpham0344.stayfinder.common.scheduling;

import java.time.Duration;
import java.time.Instant;

/** Shared lease/retry/quarantine policy for DB-claimed background jobs (booking lifecycle, reward outbox). */
public final class JobRetryPolicy {
    public static final int MAX_ATTEMPTS = 8;
    public static final int BATCH_SIZE = 100;
    public static final Duration LEASE = Duration.ofMinutes(2);
    public static final Duration BASE_BACKOFF = Duration.ofMinutes(1);
    public static final int MAX_ERROR_LENGTH = 64;

    private JobRetryPolicy() { }

    /** True when {@code attempt} (1-based, already counted) was the last permitted attempt. */
    public static boolean exhausted(int attempt) { return attempt >= MAX_ATTEMPTS; }

    /** Backoff after failed attempt n: 1m, 2m, 4m, ... */
    public static Duration backoff(int attempt) {
        int exponent = Math.min(Math.max(attempt, 1) - 1, 20);
        return BASE_BACKOFF.multipliedBy(1L << exponent);
    }

    public static Instant nextRetryAt(Instant now, int attempt) { return now.plus(backoff(attempt)); }

    public static Instant leaseUntil(Instant now) { return now.plus(LEASE); }

    /** Error code safe to persist: exception class name only (never message/stack), at most 64 chars. */
    public static String errorCode(Throwable failure) {
        String name = failure == null ? "UNKNOWN" : failure.getClass().getSimpleName();
        return sanitize(name.isEmpty() ? "UNKNOWN" : name);
    }

    public static String sanitize(String raw) {
        if (raw == null || raw.isBlank()) return "UNKNOWN";
        String clean = raw.replaceAll("[^A-Za-z0-9_.:-]", "_");
        return clean.length() <= MAX_ERROR_LENGTH ? clean : clean.substring(0, MAX_ERROR_LENGTH);
    }
}
