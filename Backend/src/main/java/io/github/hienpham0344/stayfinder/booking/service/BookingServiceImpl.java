package io.github.hienpham0344.stayfinder.booking.service;

import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationBookingView;
import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationLookup;
import io.github.hienpham0344.stayfinder.accommodation.entity.AccommodationSnapshot;
import io.github.hienpham0344.stayfinder.accommodation.repository.AccommodationSnapshotRepository;
import io.github.hienpham0344.stayfinder.booking.dto.BookingResponse;
import io.github.hienpham0344.stayfinder.booking.dto.BookingQuoteResponse;
import io.github.hienpham0344.stayfinder.promotion.service.BookingPromotions;
import io.github.hienpham0344.stayfinder.promotion.dto.PromotionDtos;
import io.github.hienpham0344.stayfinder.booking.dto.BookingDetailResponse;
import io.github.hienpham0344.stayfinder.booking.dto.CreateBookingRequest;
import io.github.hienpham0344.stayfinder.booking.entity.Booking;
import io.github.hienpham0344.stayfinder.booking.entity.BookingDetail;
import io.github.hienpham0344.stayfinder.booking.repository.BookingDetailRepository;
import io.github.hienpham0344.stayfinder.booking.repository.BookingRepository;
import io.github.hienpham0344.stayfinder.booking.mapper.BookingMapper;
import io.github.hienpham0344.stayfinder.common.enums.BookingStatus;
import io.github.hienpham0344.stayfinder.common.enums.RoomStatus;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.room.service.RoomBookingView;
import io.github.hienpham0344.stayfinder.room.service.RoomLookup;
import io.github.hienpham0344.stayfinder.room.entity.RoomSnapshot;
import io.github.hienpham0344.stayfinder.room.repository.RoomSnapshotRepository;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Autowired;
import io.github.hienpham0344.stayfinder.rewards.service.BookingRewards;
import io.github.hienpham0344.stayfinder.rewards.dto.RewardDtos;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.HashMap;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class BookingServiceImpl implements BookingService {
    private final BookingRepository bookingRepository;
    private final BookingDetailRepository bookingDetailRepository;
    private final AccommodationSnapshotRepository accommodationSnapshotRepository;
    private final RoomSnapshotRepository roomSnapshotRepository;
    private final AccommodationLookup accommodationLookup;
    private final RoomLookup roomLookup;
    private final RoomBookingAvailability roomBookingAvailability;
    private final BookingMapper mapper;
    private final BookingRewards rewards;
    private final BookingPolicy policy;
    private final BookingLifecycleService lifecycle;
    private final BookingPromotions promotions;

    @Autowired
    public BookingServiceImpl(BookingRepository bookingRepository, BookingDetailRepository bookingDetailRepository,
                              AccommodationSnapshotRepository accommodationSnapshotRepository,
                              RoomSnapshotRepository roomSnapshotRepository, AccommodationLookup accommodationLookup,
                              RoomLookup roomLookup, RoomBookingAvailability roomBookingAvailability, BookingMapper mapper,
                              BookingRewards rewards, BookingPolicy policy, BookingLifecycleService lifecycle, BookingPromotions promotions) {
        this.rewards = rewards; this.policy = policy; this.lifecycle = lifecycle; this.promotions = promotions;
        this.bookingRepository = bookingRepository;
        this.bookingDetailRepository = bookingDetailRepository;
        this.accommodationSnapshotRepository = accommodationSnapshotRepository;
        this.roomSnapshotRepository = roomSnapshotRepository;
        this.accommodationLookup = accommodationLookup;
        this.roomLookup = roomLookup;
        this.roomBookingAvailability = roomBookingAvailability;
        this.mapper = mapper;
    }

    @Override
    @Transactional(readOnly = true)
    public Page<BookingResponse> list(Pageable pageable) {
        UUID userId = CurrentUser.require().id();
        Page<Booking> bookings = bookingRepository.findByUserId(userId, pageable);
        if (bookings.isEmpty()) return bookings.map(booking -> toResponse(booking, List.of()));
        List<UUID> bookingIds = bookings.getContent().stream().map(Booking::getId).toList();
        Map<UUID, List<BookingDetailResponse>> detailsByBooking = toDetailResponses(
                bookingDetailRepository.findByBookingIdIn(bookingIds));
        return bookings.map(booking -> toResponse(booking,
                detailsByBooking.getOrDefault(booking.getId(), List.of())));
    }

    @Override
    @Transactional(readOnly = true)
    public BookingResponse get(UUID id) {
        Booking booking = owned(id);
        return toResponse(booking);
    }

    @Override
    @Transactional
    public BookingResponse create(CreateBookingRequest request) {
        BookingContext context = context(request, true);
        UUID userId = CurrentUser.require().id();
        AccommodationBookingView accommodation = context.accommodation();
        if (accommodation.partnerId() != null && accommodation.partnerId().equals(userId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Partners cannot book their own accommodation");
        }
        BigDecimal subtotal = context.subtotal();

        AccommodationSnapshot accommodationSnapshot = new AccommodationSnapshot();
        accommodationSnapshot.setAccommodationId(accommodation.id());
        accommodationSnapshot.setName(accommodation.name());
        accommodationSnapshot.setAddress(accommodation.address());
        accommodationSnapshot = accommodationSnapshotRepository.save(accommodationSnapshot);

        java.time.Instant now = policy.now();
        java.time.Instant expiresAt = policy.newExpiry();
        if (!expiresAt.isAfter(now)) {
            throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        }

        Booking booking = new Booking();
        booking.setUserId(userId);
        booking.setSubtotal(subtotal);
        booking.setTotalPrice(subtotal);
        booking.setStatus(BookingStatus.PENDING);
        booking.setCreatedAt(now);
        booking.setExpiresAt(expiresAt);
        booking = bookingRepository.save(booking);
        PromotionDtos.Discount promotion = BookingPromotions.normalize(request.promotionCode()).isEmpty()
                ? PromotionDtos.Discount.none()
                : promotions.reserve(accommodation.id(), request.promotionCode(), userId, booking.getId(), subtotal, booking.getExpiresAt());
        RewardDtos.Discount reward = request.voucherId() == null ? RewardDtos.Discount.none()
                : rewards.reserve(request.voucherId(), booking.getUserId(), booking.getId(), subtotal, booking.getExpiresAt());
        BookingQuoteResponse price = BookingPricing.calculate(subtotal, promotion, reward);
        if (request.expectedTotalPrice() != null && price.totalPrice().compareTo(request.expectedTotalPrice()) != 0) {
            throw new BusinessException(ErrorCode.CONCURRENT_UPDATE,
                    "Room or offer price has changed; please refresh the quote and try again");
        }
        booking.setPromotionId(promotion.promotionId()); booking.setPromotionCode(promotion.code());
        booking.setPromotionPolicy(promotion.policy()); booking.setPromotionDiscountAmount(promotion.amount());
        booking.setVoucherId(reward.voucherId()); booking.setVoucherPolicy(reward.policy());
        booking.setRewardDiscountAmount(reward.amount()); booking.setDiscountAmount(price.discountAmount());
        booking.setTotalPrice(price.totalPrice());

        // Round cumulative shares so the final unit absorbs only the remaining whole VND.
        BigDecimal gross = BigDecimal.ZERO;
        BigDecimal allocated = BigDecimal.ZERO;
        int remainingGuests = request.guests();
        int remainingRooms = context.rooms().size();
        for (RoomBookingView room : context.rooms()) {
            RoomSnapshot snapshot = new RoomSnapshot();
            snapshot.setRoomId(room.id());
            snapshot.setName(room.name());
            BigDecimal unitPrice = context.totals().get(room.id());
            snapshot.setPrice(unitPrice.divide(context.nights(), 0, RoundingMode.HALF_UP));
            snapshot.setDescription(room.description());
            snapshot = roomSnapshotRepository.save(snapshot);

            gross = gross.add(unitPrice);
            BigDecimal cumulative = gross.multiply(price.totalPrice()).divide(subtotal, 0, RoundingMode.HALF_UP);
            remainingRooms--;
            int guests = Math.min(room.capacity(), remainingGuests - remainingRooms);
            BookingDetail detail = new BookingDetail();
            detail.setBookingId(booking.getId());
            detail.setAccommodationSnapshotId(accommodationSnapshot.getId());
            detail.setRoomSnapshotId(snapshot.getId());
            detail.setCheckInDate(request.checkIn());
            detail.setCheckOutDate(request.checkOut());
            detail.setQuantity(1);
            detail.setGuests(guests);
            detail.setSubtotal(unitPrice);
            detail.setNetAmount(cumulative.subtract(allocated));
            bookingDetailRepository.save(detail);
            allocated = cumulative;
            remainingGuests -= guests;
        }
        return toResponse(booking);
    }

    @Override
    @Transactional
    public BookingResponse cancel(UUID id) {
        Booking booking = bookingRepository.findOwnedForPaymentUpdate(id, CurrentUser.require().id())
                .orElseThrow(() -> new BusinessException(ErrorCode.BOOKING_NOT_FOUND));
        if (booking.getStatus() == BookingStatus.CANCELLED) return toResponse(booking);
        if (booking.getStatus() == BookingStatus.PENDING) {
            String reason = policy.expired(booking) ? "EXPIRED" : "USER_CANCELLED";
            lifecycle.cancelLocked(booking, reason);
            return toResponse(booking);
        }
        if (booking.getStatus() == BookingStatus.CONFIRMED) {
            lifecycle.cancelConfirmedLocked(booking);
            return toResponse(booking);
        }
        throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
    }

    private Booking owned(UUID id) {
        return bookingRepository.findByIdAndUserId(id, CurrentUser.require().id())
                .orElseThrow(() -> new BusinessException(ErrorCode.BOOKING_NOT_FOUND));
    }

    private BookingResponse toResponse(Booking booking) {
        return toResponse(booking, toDetailResponses(bookingDetailRepository.findByBookingId(booking.getId()))
                .getOrDefault(booking.getId(), List.of()));
    }

    private Map<UUID, List<BookingDetailResponse>> toDetailResponses(List<BookingDetail> details) {
        if (details.isEmpty()) return Map.of();
        Map<UUID, AccommodationSnapshot> accommodations = new HashMap<>();
        Map<UUID, RoomSnapshot> rooms = new HashMap<>();
        List<UUID> accommodationIds = details.stream().map(BookingDetail::getAccommodationSnapshotId)
                .filter(java.util.Objects::nonNull).distinct().toList();
        List<UUID> roomIds = details.stream().map(BookingDetail::getRoomSnapshotId)
                .filter(java.util.Objects::nonNull).distinct().toList();
        accommodationSnapshotRepository.findAllById(accommodationIds)
                .forEach(item -> accommodations.put(item.getId(), item));
        roomSnapshotRepository.findAllById(roomIds)
                .forEach(item -> rooms.put(item.getId(), item));
        return details.stream().collect(Collectors.groupingBy(BookingDetail::getBookingId,
                Collectors.mapping(detail -> {
                    BookingDetailResponse base = mapper.toDetailResponse(detail);
                    AccommodationSnapshot accommodation = accommodations.get(detail.getAccommodationSnapshotId());
                    RoomSnapshot room = rooms.get(detail.getRoomSnapshotId());
                    return new BookingDetailResponse(base.id(), base.roomSnapshotId(), base.checkInDate(),
                            base.checkOutDate(), base.quantity(), base.subtotal(),
                            accommodation == null ? null : accommodation.getAccommodationId(),
                            accommodation == null ? null : accommodation.getName(),
                            room == null ? null : room.getRoomId(),
                            room == null ? null : room.getName(), detail.getGuests(),
                            detail.getStayStatus(), detail.getNetAmount());
                }, Collectors.toList())));
    }

    private BookingResponse toResponse(Booking booking, List<BookingDetailResponse> details) {
        return new BookingResponse(booking.getId(), booking.getUserId(), booking.getTotalPrice(), booking.getStatus(),
                booking.getCreatedAt(), details, policy.expiresAt(booking), booking.getCancellationReason(),
                booking.getSubtotal()==null?booking.getTotalPrice():booking.getSubtotal(), booking.getDiscountAmount(), booking.getVoucherId(), booking.getVoucherPolicy(),
                booking.getPromotionId(), booking.getPromotionCode(), booking.getPromotionDiscountAmount(), booking.getRewardDiscountAmount());
    }

    @Override
    @Transactional(readOnly = true)
    public BookingQuoteResponse quote(CreateBookingRequest request) {
        BookingContext context = context(request, false);
        UUID userId = CurrentUser.require().id();
        if (context.accommodation().partnerId() != null && context.accommodation().partnerId().equals(userId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Partners cannot book their own accommodation");
        }
        PromotionDtos.Discount promotion = BookingPromotions.normalize(request.promotionCode()).isEmpty()
                ? PromotionDtos.Discount.none() : promotions.preview(request.accommodationId(), request.promotionCode(), userId, context.subtotal());
        RewardDtos.Discount reward = request.voucherId() == null ? RewardDtos.Discount.none()
                : rewards.preview(request.voucherId(), userId, context.subtotal());
        return BookingPricing.calculate(context.subtotal(), promotion, reward);
    }

    private record BookingContext(AccommodationBookingView accommodation, List<RoomBookingView> rooms,
                                  BigDecimal nights, BigDecimal subtotal, Map<UUID,BigDecimal> totals) {}
    private BookingContext context(CreateBookingRequest request, boolean lock) {
        validateDates(request.checkIn(), request.checkOut(), request.quantity(), request.guests());
        if ((request.roomIds() == null) == (request.roomId() == null)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        List<UUID> ids = request.roomIds() == null ? List.of(request.roomId()) : request.roomIds();
        if (ids.isEmpty() || ids.size() > request.guests() || ids.stream().anyMatch(java.util.Objects::isNull)
                || ids.stream().distinct().count() != ids.size()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        // Match partner's lock order: property before physical room. Approval and room data stay atomic.
        AccommodationBookingView accommodation = (lock ? accommodationLookup.findBookingViewForUpdate(request.accommodationId())
                : accommodationLookup.findBookingView(request.accommodationId()))
                .orElseThrow(() -> new BusinessException(ErrorCode.ACCOMMODATION_NOT_FOUND));
        BigDecimal nights = BigDecimal.valueOf(ChronoUnit.DAYS.between(request.checkIn(), request.checkOut()));
        BigDecimal subtotal = BigDecimal.ZERO;
        List<RoomBookingView> rooms = new ArrayList<>();
        long capacity = 0;
        for (UUID id : ids.stream().sorted().toList()) {
            RoomBookingView room = (lock ? roomLookup.findBookingViewForUpdate(id) : roomLookup.findBookingView(id))
                    .filter(item -> request.accommodationId().equals(item.accommodationId()))
                    .filter(item -> item.status() == RoomStatus.AVAILABLE)
                    .orElseThrow(() -> new BusinessException(ErrorCode.ROOM_NOT_AVAILABLE));
            if (room.capacity() == null || room.capacity() < 1 || room.price() == null || room.price().signum() <= 0
                    || room.price().stripTrailingZeros().scale() > 0) {
                throw new BusinessException(ErrorCode.ROOM_NOT_AVAILABLE);
            }
            rooms.add(room);
            capacity += room.capacity();
        }
        // Read all overrides after acquiring every room lock. Keep each exact total for allocation.
        Map<UUID,BigDecimal> totals = new java.util.HashMap<>();
        bookingDetailRepository.customTotals(ids,request.checkIn(),request.checkOut())
                .forEach(row -> totals.put(row.getId(),row.getTotal()));
        for (var room : rooms) {
            subtotal = subtotal.add(totals.computeIfAbsent(room.id(),id -> room.price().multiply(nights)));
        }
        boolean occupied = ids.size() == 1
                ? roomBookingAvailability.hasOverlap(ids.getFirst(), request.checkIn(), request.checkOut())
                : !roomBookingAvailability.overlappingRoomIds(ids, request.checkIn(), request.checkOut()).isEmpty();
        if (capacity < request.guests() || occupied) {
            throw new BusinessException(ErrorCode.ROOM_NOT_AVAILABLE);
        }
        if (subtotal.compareTo(BigDecimal.valueOf(Long.MAX_VALUE)) > 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        if (accommodation.basePrice() != null && accommodation.basePrice().signum() < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }

        return new BookingContext(accommodation, rooms, nights, subtotal, totals);
    }

    private void validateDates(LocalDate checkIn, LocalDate checkOut, int quantity, int guests) {
        if (checkIn == null || checkOut == null || checkIn.isBefore(policy.today())
                || !checkIn.isBefore(checkOut)
                || quantity != 1 || guests < 1 || guests > 100 || checkOut.isAfter(checkIn.plusDays(365))) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
    }
}
