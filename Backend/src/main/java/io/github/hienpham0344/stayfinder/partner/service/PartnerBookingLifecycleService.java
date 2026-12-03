package io.github.hienpham0344.stayfinder.partner.service;

import io.github.hienpham0344.stayfinder.booking.entity.Booking;
import io.github.hienpham0344.stayfinder.booking.service.BookingLifecycleService;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.management.dto.ManagementJobDtos.DeferCompletionRequest;
import io.github.hienpham0344.stayfinder.management.dto.ManagementJobDtos.DeferredCompletionView;
import io.github.hienpham0344.stayfinder.management.repository.ManagementBookingRepository;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
@PreAuthorize("hasRole('PARTNER')")
public class PartnerBookingLifecycleService {
    private final ManagementBookingRepository owned;
    private final BookingLifecycleService lifecycle;

    public PartnerBookingLifecycleService(ManagementBookingRepository owned, BookingLifecycleService lifecycle) {
        this.owned = owned;
        this.lifecycle = lifecycle;
    }

    public DeferredCompletionView defer(UUID bookingId, DeferCompletionRequest request) {
        UUID partnerId = CurrentUser.require().id();
        // Ownership first; a booking owned by someone else is indistinguishable from a missing one.
        owned.findOwnedById(bookingId, partnerId).orElseThrow(() -> new BusinessException(ErrorCode.BOOKING_NOT_FOUND));
        Booking b = lifecycle.deferCompletion(bookingId, partnerId, request.deferUntil(), request.reason());
        return new DeferredCompletionView(b.getId(), b.getStatus(), b.getCompletionDeferredUntil(),
                b.getCompletionDeferredAt(), b.getCompletionDeferredBy(), b.getCompletionDeferralReason());
    }
}
