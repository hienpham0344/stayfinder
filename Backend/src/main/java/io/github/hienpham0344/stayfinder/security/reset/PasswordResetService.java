package io.github.hienpham0344.stayfinder.security.reset;

import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.common.mail.AccountMail;
import io.github.hienpham0344.stayfinder.security.EmailToken;
import io.github.hienpham0344.stayfinder.user.entity.User;
import io.github.hienpham0344.stayfinder.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;

@Service
@RequiredArgsConstructor
@Slf4j
public class PasswordResetService {
    private static final Duration VALIDITY = Duration.ofMinutes(15);
    private final PasswordResetRepository resets;
    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final AccountMail mail;
    private final Clock clock;

    private boolean eligible(User user) {
        return user.isEnabled() && user.getRole() != null && user.getPasswordHash() != null;
    }

    @Transactional
    public void request(String email) {
        if (!mail.configured()) throw new BusinessException(ErrorCode.MAIL_UNAVAILABLE);
        // A scalar lookup avoids caching account state before taking the lock.
        var user = users.findResetOwner(email.trim()).flatMap(users::lockById)
                .filter(this::eligible).filter(u -> email.trim().equalsIgnoreCase(u.getEmail().trim()));
        if (user.isEmpty()) return;
        User u = user.get();
        var reset = resets.findByUserId(u.getId()).orElseGet(PasswordReset::new);
        var now = clock.instant();
        if (reset.getRequestedAt() != null && reset.getRequestedAt().plusSeconds(60).isAfter(now)) return;
        reset.setUserId(u.getId());
        reset.setEmail(u.getEmail());
        reset.setAuthVersion(u.getAuthVersion());
        reset.setRequestedAt(now);
        reset.setMailDue(now);
        reset.setTokenHash(null);
        reset.setExpiresAt(null);
        resets.save(reset);
    }

    @Scheduled(fixedDelay = 3600000)
    @Transactional
    public void prune() {
        resets.removeExpired(clock.instant());
    }

    @Scheduled(fixedDelay = 2000)
    @Transactional
    public void deliver() {
        if (!mail.configured()) return;
        var reset = resets.findFirstByMailDueBeforeOrderByMailDueAsc(clock.instant()).orElse(null);
        if (reset == null) return;
        if (!reset.getRequestedAt().plus(VALIDITY).isAfter(clock.instant())) {
            resets.delete(reset);
            return;
        }
        String token = EmailToken.issue();
        String message = "Mở liên kết sau để đặt lại mật khẩu StayFinder trong vòng 15 phút.\n\n"
                + mail.authUrl() + "?mode=login&recovery=reset#" + token
                + "\n\nLiên kết chỉ dùng được một lần. Nếu bạn không yêu cầu, hãy bỏ qua email này.";
        try {
            mail.send(reset.getEmail(), "Đặt lại mật khẩu", message);
            reset.setTokenHash(EmailToken.digest(token));
            reset.setExpiresAt(clock.instant().plus(VALIDITY));
            reset.setMailDue(null);
        } catch (RuntimeException failure) {
            log.warn("Password reset delivery deferred");
            reset.setMailDue(clock.instant().plusSeconds(60));
        }
    }

    private BusinessException invalidLink() {
        return new BusinessException(ErrorCode.RESET_LINK_INVALID);
    }

    @Transactional
    public void confirm(String token, String password) {
        if (password.isBlank() || password.length() < 8 || password.getBytes(StandardCharsets.UTF_8).length > 72)
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        String hash = EmailToken.digest(token);
        // Use the same lock order as request and recheck the digest after waiting.
        User user = resets.owner(hash).flatMap(users::lockById).orElseThrow(this::invalidLink);
        var reset = resets.findByUserId(user.getId()).orElseThrow(this::invalidLink);
        if (!hash.equals(reset.getTokenHash()) || !reset.getExpiresAt().isAfter(clock.instant())
                || !eligible(user) || reset.getAuthVersion() != user.getAuthVersion()
                || !reset.getEmail().equals(user.getEmail())) throw invalidLink();
        user.setPasswordHash(encoder.encode(password));
        user.setAuthVersion(Math.addExact(user.getAuthVersion(), 1));
        resets.delete(reset);
    }
}
