package io.github.hienpham0344.stayfinder.security;

import io.github.hienpham0344.stayfinder.common.exception.RateLimitExceededException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Locale;

/**
 * Abuse protection for auth endpoints. There is deliberately no network-independent per-account
 * bucket: an attacker on one network must not be able to lock the account out for everyone else.
 */
@Component
public class AuthRateLimiter {
    private final RateLimiterStore store;
    private final Duration window;
    private final int loginIpLimit;
    private final int registerIpLimit;
    private final int loginPairLimit;

    @Autowired
    public AuthRateLimiter(@Value("${stayfinder.security.login-ip-attempts:50}") int loginIpLimit,
                           @Value("${stayfinder.security.registration-attempts:10}") int registerIpLimit,
                           @Value("${stayfinder.security.login-attempts:10}") int loginPairLimit,
                           @Value("${stayfinder.security.rate-limit-window:PT15M}") Duration window,
                           @Value("${stayfinder.security.rate-limit-capacity:10000}") long capacity) {
        this(loginIpLimit, registerIpLimit, loginPairLimit, window, new CaffeineRateLimiterStore(window, capacity));
    }

    AuthRateLimiter(int loginIpLimit, int registerIpLimit, int loginPairLimit, Duration window,
                    RateLimiterStore store) {
        if (loginIpLimit < 1 || registerIpLimit < 1 || loginPairLimit < 1
                || window.isZero() || window.isNegative()) {
            throw new IllegalArgumentException("Rate limit configuration must be positive");
        }
        this.loginIpLimit = loginIpLimit;
        this.registerIpLimit = registerIpLimit;
        this.loginPairLimit = loginPairLimit;
        this.window = window;
        this.store = store;
    }

    /** Pre-bind: runs before the JSON body is parsed. */
    public void checkLoginIp(String remoteAddress) {
        check("login-ip:" + ClientIpKey.of(remoteAddress), loginIpLimit);
    }

    /** Pre-bind: runs before the JSON body is parsed. */
    public void checkRegisterIp(String remoteAddress) {
        check("register-ip:" + ClientIpKey.of(remoteAddress), registerIpLimit);
    }

    /** Post-validation: scoped to (network, account) so other networks are unaffected. */
    public void checkLoginPair(String remoteAddress, String email) {
        check("login-pair:" + ClientIpKey.of(remoteAddress) + ":" + fingerprint(email), loginPairLimit);
    }

    private void check(String key, int limit) {
        RateLimiterStore.Decision decision = store.consume(key, limit, window);
        if (!decision.allowed()) throw new RateLimitExceededException(decision.retryAfter());
    }

    private static String fingerprint(String email) {
        try {
            String normalized = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(normalized.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 unavailable", exception);
        }
    }
}
