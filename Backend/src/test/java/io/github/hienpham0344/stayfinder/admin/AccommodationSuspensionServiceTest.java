package io.github.hienpham0344.stayfinder.admin;

import io.github.hienpham0344.stayfinder.accommodation.entity.Accommodation;
import io.github.hienpham0344.stayfinder.accommodation.repository.AccommodationRepository;
import io.github.hienpham0344.stayfinder.accommodation.repository.AccommodationSnapshotRepository;
import io.github.hienpham0344.stayfinder.admin.dto.AccommodationSuspensionDtos;
import io.github.hienpham0344.stayfinder.admin.repository.AccommodationSuspensionRepository;
import io.github.hienpham0344.stayfinder.admin.service.AccommodationSuspensionService;
import io.github.hienpham0344.stayfinder.audit.service.AuditService;
import io.github.hienpham0344.stayfinder.booking.repository.BookingDetailRepository;
import io.github.hienpham0344.stayfinder.booking.service.StayRefundService;
import io.github.hienpham0344.stayfinder.common.enums.AccommodationStatus;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.notification.Inbox;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentAnomalyRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentRefundRepository;
import io.github.hienpham0344.stayfinder.payment.service.PaymentExceptionService;
import io.github.hienpham0344.stayfinder.room.repository.RoomRepository;
import io.github.hienpham0344.stayfinder.room.repository.RoomSnapshotRepository;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Clock;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

class AccommodationSuspensionServiceTest {
    private final AccommodationSuspensionRepository suspension = mock(AccommodationSuspensionRepository.class);
    private final AccommodationRepository accommodations = mock(AccommodationRepository.class);
    private final AuditService audit = mock(AuditService.class);
    private final StayRefundService stayRefunds = mock(StayRefundService.class);
    private final AccommodationSuspensionService service = new AccommodationSuspensionService(
            suspension, accommodations, mock(BookingDetailRepository.class),
            mock(io.github.hienpham0344.stayfinder.booking.repository.BookingRepository.class),
            mock(io.github.hienpham0344.stayfinder.booking.repository.StayRepository.class),
            mock(io.github.hienpham0344.stayfinder.booking.service.BookingLifecycleService.class),
            stayRefunds, mock(PaymentAnomalyRepository.class), mock(PaymentExceptionService.class),
            mock(io.github.hienpham0344.stayfinder.admin.service.SuspensionTransfer.class),
            audit, mock(Inbox.class), mock(io.github.hienpham0344.stayfinder.booking.service.BookingPolicy.class));
    private final UUID admin = UUID.randomUUID();

    @BeforeEach
    void login() {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new CurrentUser(admin, "admin@example.invalid", io.github.hienpham0344.stayfinder.common.enums.UserRole.ADMIN), null, List.of()));
    }

    @AfterEach
    void cleanup() { SecurityContextHolder.clearContext(); }

    @Test
    void keepSuspendsAfterVersionCheckAndLeavesFutureUnitsUntouched() {
        UUID id = UUID.randomUUID();
        Accommodation accommodation = accommodation(id, 3);
        when(accommodations.findForBooking(id)).thenReturn(Optional.of(accommodation));
        when(suspension.futureDetails(id,null,null)).thenReturn(List.of());
        when(accommodations.saveAndFlush(accommodation)).thenReturn(accommodation);

        var result = service.decide(id, new AccommodationSuspensionDtos.DecisionRequest(
                AccommodationSuspensionDtos.Decision.KEEP, null, "reviewed", 3L, UUID.nameUUIDFromBytes("[]".getBytes()).toString()));

        assertEquals(AccommodationStatus.INACTIVE, result.status());
        verify(accommodations).saveAndFlush(accommodation);
        verifyNoInteractions(stayRefunds);
    }

    @Test
    void transferRequiresReplacementBeforeChangingAnything() {
        UUID id = UUID.randomUUID();
        Accommodation accommodation = accommodation(id, 1);
        when(accommodations.findForBooking(id)).thenReturn(Optional.of(accommodation));

        assertThrows(BusinessException.class, () -> service.decide(id,
                new AccommodationSuspensionDtos.DecisionRequest(AccommodationSuspensionDtos.Decision.TRANSFER,
                        null, "reviewed", 1L, UUID.nameUUIDFromBytes("[]".getBytes()).toString())));
        verify(accommodations, never()).saveAndFlush(any());
    }

    private static Accommodation accommodation(UUID id, long version) {
        Accommodation accommodation = new Accommodation();
        accommodation.setId(id); accommodation.setVersion(version); accommodation.setStatus(AccommodationStatus.ACTIVE);
        return accommodation;
    }
}
