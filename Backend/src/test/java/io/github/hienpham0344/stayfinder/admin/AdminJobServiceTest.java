package io.github.hienpham0344.stayfinder.admin;

import io.github.hienpham0344.stayfinder.admin.service.AdminJobService;
import io.github.hienpham0344.stayfinder.audit.service.AuditService;
import io.github.hienpham0344.stayfinder.booking.entity.Booking;
import io.github.hienpham0344.stayfinder.booking.service.BookingLifecycleService;
import io.github.hienpham0344.stayfinder.common.enums.BookingStatus;
import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.rewards.entity.BookingRewardOutbox;
import io.github.hienpham0344.stayfinder.rewards.service.BookingRewardOutboxService;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AdminJobServiceTest {
    private final BookingLifecycleService bookings = mock(BookingLifecycleService.class);
    private final BookingRewardOutboxService rewards = mock(BookingRewardOutboxService.class);
    private final AuditService audit = mock(AuditService.class);
    private final AdminJobService service = new AdminJobService(bookings, rewards, audit);
    private final UUID admin = UUID.randomUUID();

    @BeforeEach
    void login() {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new CurrentUser(admin, "a@x.io", UserRole.ADMIN), null, List.of()));
    }

    @AfterEach
    void cleanup() { SecurityContextHolder.clearContext(); }

    @Test
    void listsQuarantinedBookingsAsViews() {
        Booking b = new Booking();
        b.setId(UUID.randomUUID());
        b.setStatus(BookingStatus.PENDING);
        when(bookings.listQuarantined(any(Pageable.class))).thenReturn(new PageImpl<>(List.of(b)));
        var view = service.quarantinedBookings(0, 20).getContent().get(0);
        assertEquals(b.getId(), view.bookingId());
        assertEquals(0, view.retryCount());
    }

    @Test
    void requeueBookingConflictsWhenNotQuarantined() {
        UUID id = UUID.randomUUID();
        when(bookings.requeueQuarantined(id)).thenReturn(false);
        assertEquals(ErrorCode.RESOURCE_CONFLICT,
                assertThrows(BusinessException.class, () -> service.requeueBooking(id)).getErrorCode());
        verifyNoInteractions(audit);
    }

    @Test
    void requeueBookingAuditsOnSuccess() {
        UUID id = UUID.randomUUID();
        when(bookings.requeueQuarantined(id)).thenReturn(true);
        assertTrue(service.requeueBooking(id).requeued());
        verify(audit).record(admin, "BOOKING_JOB_REQUEUED", "BOOKING", id, null);
    }

    @Test
    void rewardsListAndRequeue() {
        BookingRewardOutbox o = new BookingRewardOutbox();
        o.setBookingId(UUID.randomUUID());
        when(rewards.listQuarantined(any(Pageable.class))).thenReturn(new PageImpl<>(List.of(o)));
        assertEquals(o.getBookingId(), service.quarantinedRewards(0, 20).getContent().get(0).bookingId());
        when(rewards.requeueQuarantined(o.getBookingId())).thenReturn(false);
        assertThrows(BusinessException.class, () -> service.requeueReward(o.getBookingId()));
        when(rewards.requeueQuarantined(o.getBookingId())).thenReturn(true);
        assertTrue(service.requeueReward(o.getBookingId()).requeued());
    }
}
