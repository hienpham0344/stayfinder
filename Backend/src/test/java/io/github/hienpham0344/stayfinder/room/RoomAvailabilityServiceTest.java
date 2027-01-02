package io.github.hienpham0344.stayfinder.room;

import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationLookup;
import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationBookingView;
import io.github.hienpham0344.stayfinder.common.enums.RoomStatus;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.room.dto.RoomResponse;
import io.github.hienpham0344.stayfinder.room.entity.Room;
import io.github.hienpham0344.stayfinder.room.mapper.RoomMapper;
import io.github.hienpham0344.stayfinder.room.repository.RoomRepository;
import io.github.hienpham0344.stayfinder.room.service.RoomServiceImpl;
import io.github.hienpham0344.stayfinder.room.repository.RoomSearchRepository;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.mockito.ArgumentCaptor;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class RoomAvailabilityServiceTest {
    private final RoomRepository roomRepository = mock(RoomRepository.class);
    private final AccommodationLookup accommodationLookup = mock(AccommodationLookup.class);
    private final RoomSearchRepository search = mock(RoomSearchRepository.class);
    private final RoomServiceImpl service = new RoomServiceImpl(roomRepository, accommodationLookup, search,
            Mappers.getMapper(RoomMapper.class), java.time.Clock.fixed(java.time.Instant.parse("2026-09-01T00:00:00Z"), java.time.ZoneOffset.UTC));
    private final UUID acc = UUID.randomUUID();

    private void accommodationExists() {
        when(accommodationLookup.findBookingView(acc)).thenReturn(Optional.of(new AccommodationBookingView(acc, null)));
    }

    @Test
    void missingAccommodationIsNotFound() {
        assertThrows(BusinessException.class, () -> service.listAvailable(acc,
                LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 2), 1, 0, 20, null));
        verify(search, never()).searchAvailable(any(), any(), any(), org.mockito.ArgumentMatchers.anyInt(), any(), any());
    }

    @Test
    void rejectsAClosedDateRangeBeforeQuerying() {
        assertThrows(BusinessException.class, () -> service.listAvailable(acc,
                LocalDate.of(2026, 10, 2), LocalDate.of(2026, 10, 2), 1, 0, 20, null));
    }

    @Test
    void delegatesFilteringAndPaginationToDatabaseWithDefaultSort() {
        accommodationExists();
        when(search.searchAvailable(eq(acc), any(), any(), eq(2), any(), any()))
                .thenReturn(new PageImpl<>(List.of(), org.springframework.data.domain.PageRequest.of(0, 20), 0));
        service.listAvailable(acc, LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 4), 2, 0, 500, null);
        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(search).searchAvailable(eq(acc), eq(LocalDate.of(2026, 10, 1)), eq(LocalDate.of(2026, 10, 4)), eq(2),
                eq(java.time.Instant.parse("2026-09-01T00:00:00Z")), captor.capture());
        assertEquals(100, captor.getValue().getPageSize());
        assertEquals("price: ASC,id: DESC", captor.getValue().getSort().toString());
    }

    @Test
    void sortAllowlistRejectsUnknownKeys() {
        accommodationExists();
        assertThrows(BusinessException.class, () -> service.listAvailable(acc,
                LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 4), 1, 0, 20, List.of("status")));
        service.getClass();
    }

    @Test
    void allowedSortKeepsIdTieBreaker() {
        accommodationExists();
        when(search.searchAvailable(any(), any(), any(), org.mockito.ArgumentMatchers.anyInt(), any(), any()))
                .thenReturn(new PageImpl<>(List.of()));
        service.listAvailable(acc, LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 4), 1, 1, 5, List.of("capacity,desc"));
        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(search).searchAvailable(any(), any(), any(), org.mockito.ArgumentMatchers.anyInt(), any(), captor.capture());
        assertEquals("capacity: DESC,id: DESC", captor.getValue().getSort().toString());
        assertEquals(1, captor.getValue().getPageNumber());
    }

    @Test
    void singleRoomLookupIsScopedToAccommodation() {
        accommodationExists();
        UUID roomId = UUID.randomUUID();
        RoomResponse found = new RoomResponse(roomId, acc, null, "A", null, null, RoomStatus.AVAILABLE, 2);
        when(search.findInAccommodation(acc, roomId)).thenReturn(Optional.of(found));
        assertEquals(found, service.get(acc, roomId));
        assertThrows(BusinessException.class, () -> service.get(acc, UUID.randomUUID()));
    }

    @Test
    void singleRoomAvailabilityEnforcesDateGuestAndErrorCodeContracts() {
        UUID roomId = UUID.randomUUID();
        LocalDate checkIn = LocalDate.of(2026, 10, 1);
        LocalDate checkOut = LocalDate.of(2026, 10, 3);

        // Past date in Asia/Ho_Chi_Minh (fixed clock is 2026-09-01T00:00:00Z -> 2026-09-01 in +07:00), >365 nights, >100 guests
        assertEquals("VALIDATION_ERROR", assertThrows(BusinessException.class, () -> service.getAvailableRoom(
                acc, roomId, LocalDate.of(2026, 8, 31), LocalDate.of(2026, 9, 2), 2)).getErrorCode().getCode());
        assertEquals("VALIDATION_ERROR", assertThrows(BusinessException.class, () -> service.getAvailableRoom(
                acc, roomId, checkIn, checkIn.plusDays(366), 2)).getErrorCode().getCode());
        assertEquals("VALIDATION_ERROR", assertThrows(BusinessException.class, () -> service.getAvailableRoom(
                acc, roomId, checkIn, checkOut, 101)).getErrorCode().getCode());

        // 404 when accommodation missing or unapproved
        assertEquals("ACCOMMODATION_NOT_FOUND", assertThrows(BusinessException.class, () -> service.getAvailableRoom(
                acc, roomId, checkIn, checkOut, 2)).getErrorCode().getCode());

        when(accommodationLookup.findBookingView(acc)).thenReturn(
                Optional.of(new AccommodationBookingView(acc, null, "River Hotel", null)));

        // 404 when room does not exist in accommodation
        assertEquals("RESOURCE_NOT_FOUND", assertThrows(BusinessException.class, () -> service.getAvailableRoom(
                acc, roomId, checkIn, checkOut, 2)).getErrorCode().getCode());

        // 409 when room status != AVAILABLE, capacity < guests, or active booking overlaps
        RoomResponse maintenance = new RoomResponse(roomId, acc, null, "Deluxe",
                java.math.BigDecimal.valueOf(1_000_000), null, RoomStatus.MAINTENANCE, 2);
        when(search.findInAccommodation(acc, roomId, checkIn, checkOut)).thenReturn(Optional.of(maintenance));
        assertEquals("ROOM_NOT_AVAILABLE", assertThrows(BusinessException.class, () -> service.getAvailableRoom(
                acc, roomId, checkIn, checkOut, 2)).getErrorCode().getCode());

        RoomResponse validRoom = new RoomResponse(roomId, acc, null, "Deluxe",
                java.math.BigDecimal.valueOf(1_000_001), null, RoomStatus.AVAILABLE, 2, java.math.BigDecimal.valueOf(2_000_001));
        when(search.findInAccommodation(acc, roomId, checkIn, checkOut)).thenReturn(Optional.of(validRoom));
        assertEquals("ROOM_NOT_AVAILABLE", assertThrows(BusinessException.class, () -> service.getAvailableRoom(
                acc, roomId, checkIn, checkOut, 3)).getErrorCode().getCode());

        when(search.isFreeOfActiveBookings(roomId, checkIn, checkOut, java.time.Instant.parse("2026-09-01T00:00:00Z")))
                .thenReturn(false);
        assertEquals("ROOM_NOT_AVAILABLE", assertThrows(BusinessException.class, () -> service.getAvailableRoom(
                acc, roomId, checkIn, checkOut, 2)).getErrorCode().getCode());

        when(search.isFreeOfActiveBookings(roomId, checkIn, checkOut, java.time.Instant.parse("2026-09-01T00:00:00Z")))
                .thenReturn(true);
        var resolved = service.getAvailableRoom(acc, roomId, checkIn, checkOut, 2);
        assertEquals(validRoom, resolved.room());
        assertEquals("River Hotel", resolved.accommodationName());
    }
}
