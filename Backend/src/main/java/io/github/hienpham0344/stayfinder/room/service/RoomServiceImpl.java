package io.github.hienpham0344.stayfinder.room.service;

import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationBookingView;
import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationLookup;
import io.github.hienpham0344.stayfinder.booking.service.BookingPolicy;
import io.github.hienpham0344.stayfinder.common.validation.Paging;
import io.github.hienpham0344.stayfinder.room.repository.RoomSearchRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import io.github.hienpham0344.stayfinder.common.enums.RoomStatus;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.room.dto.RoomResponse;
import io.github.hienpham0344.stayfinder.room.entity.Room;
import io.github.hienpham0344.stayfinder.room.mapper.RoomMapper;
import io.github.hienpham0344.stayfinder.room.repository.RoomRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.Clock;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import org.springframework.beans.factory.annotation.Autowired;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
public class RoomServiceImpl implements RoomService, RoomLookup {
    private final RoomRepository roomRepository;
    private final AccommodationLookup accommodationLookup;
    private final RoomSearchRepository searchRepository;
    private final RoomMapper mapper;
    private final Clock clock;
    private final BookingPolicy bookingPolicy;

    public RoomServiceImpl(RoomRepository roomRepository, AccommodationLookup accommodationLookup,
                           RoomSearchRepository searchRepository, RoomMapper mapper) {
        this(roomRepository, accommodationLookup, searchRepository, mapper, Clock.systemUTC());
    }

    public RoomServiceImpl(RoomRepository roomRepository, AccommodationLookup accommodationLookup,
                           RoomSearchRepository searchRepository, RoomMapper mapper, Clock clock) {
        this(roomRepository, accommodationLookup, searchRepository, mapper, clock,
                new BookingPolicy(clock, 15, "Asia/Ho_Chi_Minh", "12:00"));
    }

    @Autowired
    public RoomServiceImpl(RoomRepository roomRepository, AccommodationLookup accommodationLookup,
                           RoomSearchRepository searchRepository, RoomMapper mapper, Clock clock,
                           BookingPolicy bookingPolicy) {
        this.roomRepository = roomRepository;
        this.accommodationLookup = accommodationLookup;
        this.searchRepository = searchRepository;
        this.mapper = mapper;
        this.clock = clock;
        this.bookingPolicy = bookingPolicy;
    }

    private static final java.util.Map<String, String> SORTS = java.util.Map.of("price", "price",
            "capacity", "capacity", "name", "name", "id", "id");

    @Override
    @Transactional(readOnly = true)
    public Page<RoomResponse> listAvailable(UUID accommodationId, LocalDate checkIn, LocalDate checkOut, int guests,
                                            int page, int size, List<String> sort) {
        validateStay(checkIn, checkOut, guests);
        Pageable pageable = Paging.sorted(page, size, sort, SORTS, Sort.by(Sort.Order.asc("price")));
        requireAccommodation(accommodationId);
        return searchRepository.searchAvailable(accommodationId, checkIn, checkOut, guests, clock.instant(), pageable);
    }

    @Override
    @Transactional(readOnly = true)
    public RoomResponse get(UUID accommodationId, UUID roomId) {
        requireAccommodation(accommodationId);
        return requireRoom(accommodationId, roomId);
    }

    @Override
    @Transactional(readOnly = true)
    public AvailableRoom getAvailableRoom(UUID accommodationId, UUID roomId, LocalDate checkIn, LocalDate checkOut,
                                          int guests) {
        if (accommodationId == null || roomId == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        validateStay(checkIn, checkOut, guests);

        AccommodationBookingView accommodation = requireAccommodation(accommodationId);
        RoomResponse room = searchRepository.findInAccommodation(accommodationId, roomId, checkIn, checkOut)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        if (room.status() != RoomStatus.AVAILABLE || room.capacity() < guests
                || room.price() == null || room.price().signum() <= 0
                || !searchRepository.isFreeOfActiveBookings(roomId, checkIn, checkOut, clock.instant())) {
            throw new BusinessException(ErrorCode.ROOM_NOT_AVAILABLE);
        }
        return new AvailableRoom(room, accommodation.name());
    }

    private void validateStay(LocalDate checkIn, LocalDate checkOut, int guests) {
        if (checkIn == null || checkOut == null || !checkIn.isBefore(checkOut) || guests < 1 || guests > 100
                || checkIn.isBefore(bookingPolicy.today())
                || ChronoUnit.DAYS.between(checkIn, checkOut) > 365) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
    }

    private AccommodationBookingView requireAccommodation(UUID accommodationId) {
        return accommodationLookup.findBookingView(accommodationId)
                .orElseThrow(() -> new BusinessException(ErrorCode.ACCOMMODATION_NOT_FOUND));
    }

    private RoomResponse requireRoom(UUID accommodationId, UUID roomId) {
        return searchRepository.findInAccommodation(accommodationId, roomId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<RoomBookingView> findBookingView(UUID roomId) {
        return roomRepository.findById(roomId)
                .map(this::toBookingView);
    }

    @Override
    @Transactional
    public Optional<RoomBookingView> findBookingViewForUpdate(UUID roomId) {
        return roomRepository.findForBooking(roomId).map(this::toBookingView);
    }

    private RoomBookingView toBookingView(Room item) {
        return new RoomBookingView(item.getId(), item.getAccommodationId(), item.getPrice(), item.getStatus(),
                item.getName(), item.getDescription(), item.getCapacity());
    }
}
