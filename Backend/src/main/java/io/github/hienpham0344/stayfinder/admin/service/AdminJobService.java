package io.github.hienpham0344.stayfinder.admin.service;

import io.github.hienpham0344.stayfinder.audit.service.AuditService;
import io.github.hienpham0344.stayfinder.booking.service.BookingLifecycleService;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.management.dto.ManagementJobDtos.*;
import io.github.hienpham0344.stayfinder.management.service.ManagementPages;
import io.github.hienpham0344.stayfinder.rewards.service.BookingRewardOutboxService;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import org.springframework.data.domain.Page;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
@PreAuthorize("hasRole('ADMIN')")
public class AdminJobService {
    private final BookingLifecycleService bookings;
    private final BookingRewardOutboxService rewards;
    private final AuditService audit;

    public AdminJobService(BookingLifecycleService bookings, BookingRewardOutboxService rewards, AuditService audit) {
        this.bookings = bookings;
        this.rewards = rewards;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public Page<QuarantinedBookingView> quarantinedBookings(int page, int size) {
        return bookings.listQuarantined(ManagementPages.of(page, size)).map(b -> new QuarantinedBookingView(
                b.getId(), b.getUserId(), b.getStatus(),
                b.getLifecycleRetryCount() == null ? 0 : b.getLifecycleRetryCount(),
                b.getLifecycleLastError(), b.getLifecycleQuarantinedAt(), b.getLifecycleNextRetryAt()));
    }

    @Transactional
    public RequeueResult requeueBooking(UUID bookingId) {
        if (!bookings.requeueQuarantined(bookingId)) throw new BusinessException(ErrorCode.RESOURCE_CONFLICT);
        audit.record(CurrentUser.require().id(), "BOOKING_JOB_REQUEUED", "BOOKING", bookingId, null);
        return new RequeueResult(bookingId, true);
    }

    @Transactional(readOnly = true)
    public Page<QuarantinedRewardOutboxView> quarantinedRewards(int page, int size) {
        return rewards.listQuarantined(ManagementPages.of(page, size)).map(o -> new QuarantinedRewardOutboxView(
                o.getBookingId(), o.getUserId(), o.getPaidAmount(), o.getRetryCount(), o.getLastError(),
                o.getQuarantinedAt(), o.getCreatedAt()));
    }

    @Transactional
    public RequeueResult requeueReward(UUID bookingId) {
        if (!rewards.requeueQuarantined(bookingId)) throw new BusinessException(ErrorCode.RESOURCE_CONFLICT);
        audit.record(CurrentUser.require().id(), "REWARD_OUTBOX_REQUEUED", "BOOKING", bookingId, null);
        return new RequeueResult(bookingId, true);
    }
}
