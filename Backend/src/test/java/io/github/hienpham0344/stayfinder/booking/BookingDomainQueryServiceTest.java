package io.github.hienpham0344.stayfinder.booking;

import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationLookup;
import io.github.hienpham0344.stayfinder.booking.entity.Booking;
import io.github.hienpham0344.stayfinder.booking.entity.BookingDetail;
import io.github.hienpham0344.stayfinder.booking.repository.BookingDetailRepository;
import io.github.hienpham0344.stayfinder.booking.repository.BookingRepository;
import io.github.hienpham0344.stayfinder.booking.service.BookingDomainQueryService;
import io.github.hienpham0344.stayfinder.common.enums.BookingStatus;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Set;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.*;

class BookingDomainQueryServiceTest {
    private final BookingRepository bookings = mock(BookingRepository.class);
    private final BookingDetailRepository details = mock(BookingDetailRepository.class);
    private final AccommodationLookup accommodations = mock(AccommodationLookup.class);
    private final BookingDomainQueryService service = new BookingDomainQueryService(bookings, details, accommodations,
            new io.github.hienpham0344.stayfinder.booking.service.BookingPolicy(java.time.Clock.systemUTC(),15,"Asia/Ho_Chi_Minh","12:00"));

    @Test
    void activeChangeHoldsBlockBothSingleRoomAndGroupBookings() {
        UUID booked = UUID.randomUUID(), held = UUID.randomUUID(), free = UUID.randomUUID();
        List<UUID> ids = List.of(booked, held, free);
        LocalDate start = LocalDate.of(2027, 4, 1), end = start.plusDays(1);
        when(details.findActiveOverlappingRoomIds(eq(ids), eq(start), eq(end), eq(BookingStatus.CONFIRMED),
                eq(BookingStatus.PENDING), any(), any())).thenReturn(List.of(booked));
        when(details.findHeldRoomIds(eq(ids), eq(start), eq(end), any())).thenReturn(List.of(held));
        when(details.findHeldRoomIds(eq(List.of(held)), eq(start), eq(end), any())).thenReturn(List.of(held));

        assertTrue(service.hasOverlap(held, start, end));
        assertEquals(Set.of(booked, held), service.overlappingRoomIds(ids, start, end));
    }

    @Test
    void completedBookingMatchesAccommodationThroughItsSnapshot() {
        UUID userId = UUID.randomUUID();
        UUID bookingId = UUID.randomUUID();
        UUID accommodationId = UUID.randomUUID();
        UUID snapshotId = UUID.randomUUID();
        Booking booking = new Booking();
        booking.setId(bookingId);
        booking.setStatus(BookingStatus.COMPLETED);
        BookingDetail detail = new BookingDetail();
        detail.setAccommodationSnapshotId(snapshotId);
        when(bookings.findByIdAndUserId(bookingId, userId)).thenReturn(Optional.of(booking));
        when(details.findByBookingId(bookingId)).thenReturn(List.of(detail));
        when(accommodations.snapshotBelongsToAccommodation(snapshotId, accommodationId)).thenReturn(true);

        assertTrue(service.hasCompletedBookingForAccommodation(userId, bookingId, accommodationId));
    }
}
