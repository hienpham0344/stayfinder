package io.github.hienpham0344.stayfinder.booking.service;
import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationLookup;
import io.github.hienpham0344.stayfinder.booking.entity.Booking;
import io.github.hienpham0344.stayfinder.booking.entity.BookingDetail;
import io.github.hienpham0344.stayfinder.booking.repository.BookingRepository;
import io.github.hienpham0344.stayfinder.booking.repository.BookingDetailRepository;
import io.github.hienpham0344.stayfinder.room.entity.RoomSnapshot;
import io.github.hienpham0344.stayfinder.room.repository.RoomSnapshotRepository;
import io.github.hienpham0344.stayfinder.room.service.RoomBookingView;
import io.github.hienpham0344.stayfinder.room.service.RoomLookup;
import io.github.hienpham0344.stayfinder.common.enums.BookingStatus;
import io.github.hienpham0344.stayfinder.common.enums.RoomStatus;
import io.github.hienpham0344.stayfinder.common.exception.*;
import io.github.hienpham0344.stayfinder.rewards.service.BookingRewards;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
public class BookingPaymentOperationsImpl implements BookingPaymentOperations {
    @Autowired private io.github.hienpham0344.stayfinder.booking.repository.ChangeRepository changes;
    @Autowired private BookingChangeService changeService;
    private final BookingRepository repository;
    private final BookingPolicy policy;
    private final BookingRewards rewards;
    private final BookingDetailRepository details;
    private final RoomSnapshotRepository snapshots;
    private final RoomLookup rooms;
    private final io.github.hienpham0344.stayfinder.promotion.service.BookingPromotions promotions;
    private final AccommodationLookup accommodations;

    public BookingPaymentOperationsImpl(BookingRepository repository, BookingPolicy policy, BookingRewards rewards,
                                        BookingDetailRepository details, RoomSnapshotRepository snapshots, RoomLookup rooms,
                                        io.github.hienpham0344.stayfinder.promotion.service.BookingPromotions promotions) {
        this(repository, policy, rewards, details, snapshots, rooms, promotions, null);
    }

    @Autowired
    public BookingPaymentOperationsImpl(BookingRepository repository, BookingPolicy policy, BookingRewards rewards,
                                        BookingDetailRepository details, RoomSnapshotRepository snapshots, RoomLookup rooms,
                                        io.github.hienpham0344.stayfinder.promotion.service.BookingPromotions promotions,
                                        AccommodationLookup accommodations) {
        this.repository=repository; this.policy=policy; this.rewards=rewards;
        this.details=details; this.snapshots=snapshots; this.rooms=rooms;
        this.promotions=promotions; this.accommodations=accommodations;
    }
    @Transactional(readOnly=true) public Optional<BookingPaymentView> find(UUID id) { return repository.findById(id).map(this::view); }
    @Transactional public Optional<BookingPaymentView> findForUpdate(UUID id) {
        lockRooms(id, false);
        return repository.findForPaymentUpdate(id).map(this::view);
    }
    @Transactional(readOnly=true) public Optional<BookingPaymentView> findOwned(UUID id,UUID userId) { return repository.findByIdAndUserId(id,userId).map(this::view); }
    @Transactional public Optional<BookingPaymentView> findOwnedForUpdate(UUID id,UUID userId) {
        if (!repository.existsByIdAndUserId(id,userId)) return Optional.empty();
        lockRooms(id, true);
        return repository.findOwnedForPaymentUpdate(id,userId).map(this::view);
    }
    @Transactional public void confirm(UUID id) {
        lockRooms(id, true);
        Booking booking = repository.findForPaymentUpdate(id).orElseThrow(() -> new BusinessException(ErrorCode.BOOKING_NOT_FOUND));
        if (booking.getStatus()==BookingStatus.CONFIRMED) {
            if (changeService!=null) changeService.paid(booking);
            return;
        }
        if (booking.getStatus()==BookingStatus.COMPLETED) return;
        if (booking.getStatus()!=BookingStatus.PENDING || policy.expired(booking)) throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        promotions.consume(id, booking.getPromotionId());
        rewards.consume(id, booking.getVoucherId());
        // A voucher lock may have waited across the expiry boundary; validate again before confirming.
        if (policy.expired(booking)) throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        booking.setStatus(BookingStatus.CONFIRMED); repository.saveAndFlush(booking); // flush: surface M4 23P01 overlap inside this tx
    }
    private void lockRooms(UUID bookingId, boolean enforceAvailability) {
        // Confirmation and booking creation serialize on the same physical room before touching a booking.
        // Without this, a confirmation started before expiry could commit after another booking reserved the room.
        List<BookingDetail> bookingDetails = details.findByBookingId(bookingId);
        List<UUID> snapshotIds = bookingDetails.stream().map(BookingDetail::getRoomSnapshotId).filter(java.util.Objects::nonNull).toList();
        Map<UUID, Integer> maxGuestsByRoomId = new HashMap<>();
        Map<UUID, RoomSnapshot> snapshotById = new HashMap<>();
        snapshots.findAllById(snapshotIds).forEach(s -> snapshotById.put(s.getId(), s));
        for (BookingDetail detail : bookingDetails) {
            RoomSnapshot snap = snapshotById.get(detail.getRoomSnapshotId());
            if (snap != null && snap.getRoomId() != null) {
                int guests = detail.getGuests() == null ? 1 : detail.getGuests();
                maxGuestsByRoomId.merge(snap.getRoomId(), guests, Math::max);
            }
        }
        snapshotById.values().forEach(snapshot -> { if (snapshot.getRoomId()!=null) maxGuestsByRoomId.putIfAbsent(snapshot.getRoomId(),1); });
        if (changes!=null) changes.active(bookingId,policy.now()).ifPresent(h ->
                maxGuestsByRoomId.putIfAbsent(h.roomId(),1));
        maxGuestsByRoomId.keySet().stream().sorted()
                .forEach(roomId -> {
                    Optional<RoomBookingView> locked = rooms.findBookingViewForUpdate(roomId);
                    if (!enforceAvailability) return;
                    RoomBookingView room = locked.orElseThrow(() -> new BusinessException(ErrorCode.ROOM_NOT_AVAILABLE));
                    int requiredGuests = maxGuestsByRoomId.getOrDefault(roomId, 1);
                    if (room.status() != RoomStatus.AVAILABLE
                            || room.capacity() == null || room.capacity() < requiredGuests
                            || (accommodations != null && room.accommodationId() != null
                                && accommodations.findBookingView(room.accommodationId()).isEmpty())) {
                        throw new BusinessException(ErrorCode.ROOM_NOT_AVAILABLE);
                    }
                });
    }
    private BookingPaymentView view(Booking b) {
        if (changes!=null && b.getStatus()==BookingStatus.CONFIRMED) {
            var hold=changes.active(b.getId(),policy.now()).filter(h -> h.delta().signum()>0);
            if (hold.isPresent()) return new BookingPaymentView(b.getId(),b.getUserId(),hold.get().delta(),BookingStatus.PENDING,hold.get().expires());
        }
        return new BookingPaymentView(b.getId(),b.getUserId(),b.getTotalPrice(),b.getStatus(),policy.expiresAt(b)); }
}
