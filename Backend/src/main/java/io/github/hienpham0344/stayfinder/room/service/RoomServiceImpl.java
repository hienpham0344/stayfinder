package io.github.hienpham0344.stayfinder.room.service;

import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationLookup;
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
import org.springframework.beans.factory.annotation.Autowired;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Service
public class RoomServiceImpl implements RoomService, RoomLookup {
    private final RoomRepository roomRepository;
    private final AccommodationLookup accommodationLookup;
    private final RoomSearchRepository searchRepository;
    private final RoomMapper mapper;
    private final Clock clock;

    public RoomServiceImpl(RoomRepository roomRepository, AccommodationLookup accommodationLookup,
                           RoomSearchRepository searchRepository, RoomMapper mapper) {
        this(roomRepository, accommodationLookup, searchRepository, mapper, Clock.systemUTC());
    }

    @Autowired
    public RoomServiceImpl(RoomRepository roomRepository, AccommodationLookup accommodationLookup,
                           RoomSearchRepository searchRepository, RoomMapper mapper, Clock clock) {
        this.roomRepository = roomRepository;
        this.accommodationLookup = accommodationLookup;
        this.searchRepository = searchRepository;
        this.mapper = mapper;
        this.clock = clock;
    }

    private static final java.util.Map<String, String> SORTS = java.util.Map.of("price", "price",
            "capacity", "capacity", "name", "name", "id", "id");

    @Override
    @Transactional(readOnly = true)
    public Page<RoomResponse> listAvailable(UUID accommodationId, LocalDate checkIn, LocalDate checkOut, int guests,
                                            int page, int size, List<String> sort) {
        if (checkIn == null || checkOut == null || !checkIn.isBefore(checkOut) || guests < 1 || guests > 100
                || checkIn.isBefore(LocalDate.now(clock.withZone(ZoneId.of("Asia/Ho_Chi_Minh"))))
                || checkOut.isAfter(checkIn.plusDays(365))) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        Pageable pageable = Paging.sorted(page, size, sort, SORTS, Sort.by(Sort.Order.asc("price")));
        if (accommodationLookup.findBookingView(accommodationId).isEmpty()) {
            throw new BusinessException(ErrorCode.ACCOMMODATION_NOT_FOUND);
        }
        return searchRepository.searchAvailable(accommodationId, checkIn, checkOut, guests, clock.instant(), pageable);
    }

    @Override
    @Transactional(readOnly = true)
    public RoomResponse get(UUID accommodationId, UUID roomId) {
        if (accommodationLookup.findBookingView(accommodationId).isEmpty()) {
            throw new BusinessException(ErrorCode.ACCOMMODATION_NOT_FOUND);
        }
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
