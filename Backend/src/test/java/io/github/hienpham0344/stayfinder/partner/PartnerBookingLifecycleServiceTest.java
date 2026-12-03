package io.github.hienpham0344.stayfinder.partner;

import io.github.hienpham0344.stayfinder.booking.entity.Booking;
import io.github.hienpham0344.stayfinder.booking.service.BookingLifecycleService;
import io.github.hienpham0344.stayfinder.common.enums.BookingStatus;
import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.management.dto.ManagementJobDtos.DeferCompletionRequest;
import io.github.hienpham0344.stayfinder.management.repository.ManagementBookingRepository;
import io.github.hienpham0344.stayfinder.partner.service.PartnerBookingLifecycleService;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PartnerBookingLifecycleServiceTest {
    private final ManagementBookingRepository owned = mock(ManagementBookingRepository.class);
    private final BookingLifecycleService lifecycle = mock(BookingLifecycleService.class);
    private final PartnerBookingLifecycleService service = new PartnerBookingLifecycleService(owned, lifecycle);
    private final UUID partner = UUID.randomUUID();

    @BeforeEach
    void login() {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new CurrentUser(partner, "p@x.io", UserRole.PARTNER), null, List.of()));
    }

    @AfterEach
    void cleanup() { SecurityContextHolder.clearContext(); }

    @Test
    void nonOwnerIsRejectedWithoutTouchingLifecycle() {
        UUID id = UUID.randomUUID();
        when(owned.findOwnedById(id, partner)).thenReturn(Optional.empty());
        var request = new DeferCompletionRequest(Instant.now().plusSeconds(60), "late checkout");
        assertEquals(ErrorCode.BOOKING_NOT_FOUND,
                assertThrows(BusinessException.class, () -> service.defer(id, request)).getErrorCode());
        verifyNoInteractions(lifecycle);
    }

    @Test
    void ownerDefersAndGetsView() {
        UUID id = UUID.randomUUID();
        Instant until = Instant.now().plusSeconds(3600);
        Booking b = new Booking();
        b.setId(id);
        b.setStatus(BookingStatus.CONFIRMED);
        b.setCompletionDeferredUntil(until);
        b.setCompletionDeferredBy(partner);
        b.setCompletionDeferralReason("why");
        when(owned.findOwnedById(id, partner)).thenReturn(Optional.of(b));
        when(lifecycle.deferCompletion(id, partner, until, "why")).thenReturn(b);
        var view = service.defer(id, new DeferCompletionRequest(until, "why"));
        assertEquals(until, view.deferredUntil());
        assertEquals(partner, view.deferredBy());
    }
}
