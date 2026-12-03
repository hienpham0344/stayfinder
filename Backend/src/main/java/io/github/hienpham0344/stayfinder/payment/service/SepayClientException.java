package io.github.hienpham0344.stayfinder.payment.service;

import java.time.Duration;

/** Failure talking to the SePay transactions API; code is persisted as the run's last_error_code. */
public class SepayClientException extends RuntimeException {
    private final String code;
    private final Duration retryAfter;
    public SepayClientException(String code, Duration retryAfter, Throwable cause) {
        super(code, cause); this.code = code; this.retryAfter = retryAfter;
    }
    public String code() { return code; }
    public Duration retryAfter() { return retryAfter; }
}
