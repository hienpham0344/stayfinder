package io.github.hienpham0344.stayfinder.security.signup;

import io.github.hienpham0344.stayfinder.common.exception.*;
import io.github.hienpham0344.stayfinder.common.mail.AccountMail;
import io.github.hienpham0344.stayfinder.security.*;
import io.github.hienpham0344.stayfinder.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.Locale;

@Service @RequiredArgsConstructor @Slf4j
@Transactional
public class SignupService {
    private final PendingSignupRepository pending;
    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final AuthService auth;
    private final AccountMail mail;
    private final Clock clock;

    public void start(RegisterRequest request) {
        if (!mail.configured()) throw new BusinessException(ErrorCode.MAIL_UNAVAILABLE);
        if (request.password().getBytes(StandardCharsets.UTF_8).length > 72)
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        if (users.findByEmailIgnoreCase(email).isPresent()) throw new BusinessException(ErrorCode.DUPLICATE_RESOURCE);
        var s = pending.findByEmail(email).orElseGet(PendingSignup::new);
        if (s.getRequestedAt() != null && s.getRequestedAt().plusSeconds(60).isAfter(clock.instant()))
            throw new BusinessException(ErrorCode.TOO_MANY_REQUESTS);
        s.setEmail(email);
        s.setFullName(request.fullName().trim());
        s.setPasswordHash(encoder.encode(request.password()));
        queue(s);
        pending.save(s);
    }

    private void queue(PendingSignup s) {
        s.setRequestedAt(clock.instant());
        s.setMailDue(s.getRequestedAt());
        s.setTokenHash(null);
        s.setExpiresAt(null);
    }

    public void resend(String email) {
        if (!mail.configured()) throw new BusinessException(ErrorCode.MAIL_UNAVAILABLE);
        pending.findByEmail(email.trim().toLowerCase(Locale.ROOT))
                .filter(s -> !s.getRequestedAt().plusSeconds(60).isAfter(clock.instant()))
                .ifPresent(this::queue);
    }

    @Scheduled(fixedDelay=3000)
    public void deliver() {
        if (!mail.configured()) return;
        var s = pending.findFirstByMailDueBeforeOrderByMailDueAsc(clock.instant()).orElse(null);
        if (s == null) return;
        if (s.getRequestedAt().plusSeconds(1800).isBefore(clock.instant())) {
            s.setMailDue(null);
            return;
        }
        String token = EmailToken.issue();
        try {
            mail.send(s.getEmail(), "Xác minh email", "Mở liên kết trong vòng 30 phút và nhập mật khẩu bạn đã đăng ký để xác minh email.\n"
                    + mail.authUrl() + "?mode=login&recovery=verify#" + token
                    + "\nNếu bạn không đăng ký, vui lòng bỏ qua thư này.");
            s.setTokenHash(EmailToken.digest(token));
            s.setExpiresAt(clock.instant().plusSeconds(1800));
            s.setMailDue(null);
        } catch (RuntimeException failure) {
            log.warn("Signup email deferred");
            s.setMailDue(clock.instant().plusSeconds(60));
        }
    }

    @Scheduled(fixedDelay=3600000)
    public void prune() {
        pending.removeExpired(clock.instant().minus(Duration.ofDays(1)));
    }

    public void confirm(String token, String password) {
        String hash = EmailToken.digest(token);
        var s = pending.findByTokenHash(hash)
                .filter(row -> hash.equals(row.getTokenHash()) && row.getExpiresAt().isAfter(clock.instant()))
                .orElseThrow(() -> new BusinessException(ErrorCode.RESET_LINK_INVALID));
        if (password.getBytes(StandardCharsets.UTF_8).length > 72 || !encoder.matches(password, s.getPasswordHash()))
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        auth.register(s.getFullName(), s.getEmail(), password);
        pending.delete(s);
    }
}
