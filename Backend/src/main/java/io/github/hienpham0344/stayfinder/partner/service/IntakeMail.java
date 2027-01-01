package io.github.hienpham0344.stayfinder.partner.service;

import io.github.hienpham0344.stayfinder.partner.entity.PartnerApplication.Status;
import io.github.hienpham0344.stayfinder.partner.repository.PartnerApplicationRepository;
import java.security.SecureRandom;
import java.time.*;
import java.util.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import io.github.hienpham0344.stayfinder.common.mail.AccountMail;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service @Slf4j @RequiredArgsConstructor
public class IntakeMail {
    private final PartnerApplicationRepository applications;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();
    private final AccountMail mail;

    @Scheduled(fixedDelay=10000)
    @Transactional
    public void deliver() {
        if (!mail.configured()) return;
        var a = applications.findFirstByMailDueBeforeOrderByMailDueAsc(clock.instant()).orElse(null);
        if (a == null) return;
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        boolean activation = a.getStatus() == Status.APPROVED;
        String subject = switch (a.getStatus()) {
            case PENDING -> "Đã nhận hồ sơ đối tác";
            case APPROVED -> "Kích hoạt tài khoản đối tác";
            case REJECTED -> "Hồ sơ chưa được phê duyệt";
            case CHANGES -> "Vui lòng bổ sung hồ sơ";
        };
        String message = subject + "\nMã hồ sơ " + a.getId() + "\n"
                + (a.getReason() == null ? "" : a.getReason() + "\n")
                + (activation ? "Tài khoản " + a.getEmail() + "\nĐặt mật khẩu trong 24 giờ" : "Xem hồ sơ trong 30 ngày")
                + "\n" + mail.authUrl() + "?mode=create&intake=1#" + token + "\nKhông chia sẻ liên kết này.";
        try {
            mail.send(a.getEmail(), subject, message);
            a.setLinkHash(IntakeService.hash(token));
            a.setExpiresAt(clock.instant().plus(Duration.ofDays(activation ? 1 : 30)));
            a.setMailDue(null);
        } catch (RuntimeException failure) {
            log.warn("Partner email deferred for application {}", a.getId());
            a.setMailDue(clock.instant().plusSeconds(300));
        }
    }
}
