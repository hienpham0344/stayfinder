package io.github.hienpham0344.stayfinder.support;

import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.notification.Inbox;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;

import static io.github.hienpham0344.stayfinder.common.exception.ErrorCode.*;
import static io.github.hienpham0344.stayfinder.support.SupportController.*;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class SupportService {
    private final SupportRepository repository;
    private final Inbox inbox;

    public List<Ticket> list(int page) {
        var user = CurrentUser.require();
        if (page < 0) throw new BusinessException(VALIDATION_ERROR);
        return repository.list(user.id(), user.role() == UserRole.ADMIN, page);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Detail detail(UUID id) {
        var user = CurrentUser.require();
        var owned = repository.find(id, user.id(), user.role() == UserRole.ADMIN, false)
                .orElseThrow(() -> new BusinessException(RESOURCE_NOT_FOUND));
        return new Detail(owned.ticket(), repository.messages(id));
    }

    public List<Contact> contacts(UUID id) {
        var user = CurrentUser.require();
        String status = bookingStatus(id, user);
        if (user.role() != UserRole.ADMIN && !status.equals("confirmed") && !status.equals("completed")) {
            throw new BusinessException(BOOKING_INVALID_STATE);
        }
        return repository.contacts(id);
    }

    private String bookingStatus(UUID booking, CurrentUser user) {
        return repository.bookingStatus(booking, user.id(), user.role() == UserRole.ADMIN)
                .orElseThrow(() -> new BusinessException(BOOKING_NOT_FOUND));
    }

    @Transactional
    public Detail create(Create request) {
        var user = CurrentUser.require();
        boolean admin = user.role() == UserRole.ADMIN;
        UUID booking = request.bookingId(), target = request.targetId();
        if (booking != null && !(user.role() == UserRole.PARTNER && repository.managesBooking(booking,user.id()))) {
            bookingStatus(booking, user);
        }
        boolean valid = switch (request.kind()) {
            case HELP -> target == null;
            case DISPUTE -> booking != null && target == null;
            case PROPERTY -> target != null && repository.property(target, booking, admin);
            case REVIEW -> target != null && repository.review(target, booking, admin);
        };
        if (!valid) throw new BusinessException(VALIDATION_ERROR);
        String evidence = evidence(request.evidenceUrl());
        UUID id = UUID.randomUUID();
        repository.create(id, user.id(), request);
        return append(id, user, user.id(), request.body(), evidence, Status.OPEN);
    }

    @Transactional
    public Detail reply(UUID id, Reply request) {
        var user = CurrentUser.require();
        boolean admin = user.role() == UserRole.ADMIN;
        var owned = repository.find(id, user.id(), admin, true)
                .orElseThrow(() -> new BusinessException(RESOURCE_NOT_FOUND));
        if (!admin && request.status() != null) throw new BusinessException(FORBIDDEN);
        if (!admin && (owned.ticket().status()==Status.RESOLVED || owned.ticket().status()==Status.REJECTED)) {
            throw new BusinessException(RESOURCE_CONFLICT);
        }
        Status status = request.status() == null ? owned.ticket().status() : request.status();
        return append(id, user, owned.requester(), request.body(), evidence(request.evidenceUrl()), status);
    }

    private Detail append(UUID id, CurrentUser user, UUID requester, String body, String evidence, Status status) {
        UUID message = UUID.randomUUID();
        repository.append(id, message, user.id(), user.role() == UserRole.ADMIN, body, evidence, status);
        Detail result = detail(id);
        var recipients = new LinkedHashSet<>(repository.admins());
        recipients.add(requester);
        for (UUID recipient : recipients) {
            inbox.send(recipient, "support:" + message, "Cập nhật yêu cầu hỗ trợ",
                    result.ticket().subject(), result.ticket().bookingId(), id);
        }
        return result;
    }

    private String evidence(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            URI uri = URI.create(value.strip());
            if (("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
                    && uri.getHost() != null && uri.getUserInfo() == null && uri.getPort() <= 65535) {
                return uri.toString();
            }
        } catch (IllegalArgumentException ignored) {
            // Return the same validation error for malformed and unsupported URLs.
        }
        throw new BusinessException(VALIDATION_ERROR);
    }
}
