package io.github.hienpham0344.stayfinder.partner.service;

import io.github.hienpham0344.stayfinder.audit.service.AuditService;
import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.common.exception.*;
import io.github.hienpham0344.stayfinder.management.service.ManagementValidation;
import io.github.hienpham0344.stayfinder.partner.dto.Intake.*;
import io.github.hienpham0344.stayfinder.partner.entity.*;
import io.github.hienpham0344.stayfinder.partner.entity.PartnerApplication.Status;
import io.github.hienpham0344.stayfinder.partner.repository.*;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import io.github.hienpham0344.stayfinder.user.entity.User;
import io.github.hienpham0344.stayfinder.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.util.*;

@Service @RequiredArgsConstructor @Transactional
public class IntakeService {
    private final PartnerApplicationRepository applications;
    private final EvidenceRepository evidence;
    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final AuditService audit;
    private final Clock clock;

    static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    private PartnerApplication requireLink(String token) {
        return applications.findByLinkHash(hash(token))
                .filter(a -> a.getExpiresAt().isAfter(clock.instant()))
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
    }

    private void queue(PartnerApplication a) {
        a.setLinkHash(null);
        a.setExpiresAt(null);
        a.setMailDue(clock.instant());
    }

    private String image(String value) {
        if (value != null && (value.startsWith("data:image/jpeg;base64,/9j/") ||
                value.startsWith("data:image/png;base64,iVBORw0KGgo"))) {
            try {
                byte[] bytes = Base64.getDecoder().decode(value.substring(value.indexOf(',') + 1));
                if (bytes.length > 64 && bytes.length <= 2_000_000) return value;
            } catch (IllegalArgumentException ignored) { }
        }
        throw new BusinessException(ErrorCode.VALIDATION_ERROR);
    }

    public Receipt submit(Form f) {
        String email = f.email().trim().toLowerCase(Locale.ROOT);
        PartnerApplication a;
        if (f.token() == null) {
            if (users.findByEmailIgnoreCase(email).isPresent() ||
                    applications.findFirstByEmailOrderByCreatedAtDesc(email).filter(x -> x.getStatus() != Status.REJECTED).isPresent())
                throw new BusinessException(ErrorCode.DUPLICATE_RESOURCE);
            a = new PartnerApplication();
            a.setEmail(email);
        } else {
            a = requireLink(f.token());
            if (a.getStatus() != Status.CHANGES || !email.equals(a.getEmail()))
                throw new BusinessException(ErrorCode.FORBIDDEN);
        }
        a.setRepresentative(f.representative().trim());
        a.setBusinessName(f.businessName().trim());
        a.setPhone(f.phone());
        a.setTaxCode(f.taxCode());
        a.setRegistrationNumber(f.registrationNumber().trim());
        a.setAddress(f.address().trim());
        a.setDescription(f.description().trim());
        a.setStatus(Status.PENDING);
        a.setCreatedAt(clock.instant());
        a.setReason(null);
        a.setReviewedAt(null);
        a.setReviewedBy(null);
        queue(a);
        applications.saveAndFlush(a);
        evidence.save(new PartnerEvidence(a.getId(), image(f.certificate()), image(f.photo())));
        return receipt(a, null);
    }

    private Receipt receipt(PartnerApplication a, Form form) {
        return new Receipt(a.getId(), a.getBusinessName(), a.getCreatedAt(), a.getStatus(), a.getReason(), form);
    }

    public Receipt status(Action action) {
        PartnerApplication a = requireLink(action.token());
        return receipt(a, new Form(a.getRepresentative(), a.getEmail(), a.getPhone(), a.getBusinessName(),
                a.getTaxCode(), a.getRegistrationNumber(), a.getAddress(), a.getDescription(), null, null, null));
    }

    public void resend(Resend request) {
        applications.findFirstByEmailOrderByCreatedAtDesc(request.email().trim().toLowerCase(Locale.ROOT))
                .filter(a -> a.getMailDue() == null && a.getLinkHash() != null)
                .filter(a -> {
                    long lifetime = a.getStatus() == Status.APPROVED ? 86400 : 2592000;
                    return a.getExpiresAt().minusSeconds(lifetime).plusSeconds(300).isBefore(clock.instant());
                })
                // Preserve the previous link until the replacement email is accepted.
                .ifPresent(a -> a.setMailDue(clock.instant()));
    }

    @PreAuthorize("hasRole('ADMIN')")
    public Proof proof(UUID id) {
        PartnerEvidence e = evidence.findById(id).orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        return new Proof(e.getCertificate(), e.getPhoto());
    }

    @PreAuthorize("hasRole('ADMIN')")
    public void decide(UUID id, Decision d) {
        PartnerApplication a = applications.lockIntake(id).orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        ManagementValidation.version(d.version(), a.getVersion());
        if (a.getEmail() == null || a.getStatus() != Status.PENDING || d.status() == Status.PENDING)
            throw new BusinessException(ErrorCode.RESOURCE_CONFLICT);
        if (d.status() == Status.APPROVED) {
            if (users.findByEmailIgnoreCase(a.getEmail()).isPresent())
                throw new BusinessException(ErrorCode.DUPLICATE_RESOURCE);
            User u = new User();
            u.setId(UUID.randomUUID());
            u.setFullName(a.getRepresentative());
            u.setEmail(a.getEmail());
            u.setPhone(a.getPhone());
            u.setRole(UserRole.PARTNER);
            u.setLoyaltyTier(1);
            u.setCreatedAt(clock.instant());
            u.setPasswordHash(encoder.encode(UUID.randomUUID().toString()));
            u.setEnabled(false);
            users.saveAndFlush(u);
            a.setUserId(u.getId());
        }
        a.setStatus(d.status());
        a.setReason(d.reason().trim());
        a.setReviewedBy(CurrentUser.require().id());
        a.setReviewedAt(clock.instant());
        queue(a);
        audit.record(a.getReviewedBy(), "PARTNER_APPLICATION_" + d.status(), "partner_application", id, a.getReason());
    }

    public void activate(Action action) {
        PartnerApplication a = requireLink(action.token());
        String password = action.password();
        if (a.getStatus() != Status.APPROVED || password == null || password.isBlank() || password.length() < 8
                || password.getBytes(StandardCharsets.UTF_8).length > 72)
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        User u = users.lockById(a.getUserId()).orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));
        if (u.isEnabled() || u.getRole() != UserRole.PARTNER || u.getAuthVersion() != 0 || !a.getEmail().equals(u.getEmail()))
            throw new BusinessException(ErrorCode.FORBIDDEN);
        u.setPasswordHash(encoder.encode(password));
        u.setEnabled(true);
        u.setAuthVersion(1);
        a.setLinkHash(null);
        a.setExpiresAt(null);
        a.setMailDue(null);
    }
}
