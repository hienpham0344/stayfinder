package io.github.hienpham0344.stayfinder.booking.service;

import io.github.hienpham0344.stayfinder.booking.dto.StayViews.*;
import io.github.hienpham0344.stayfinder.booking.entity.Booking;
import io.github.hienpham0344.stayfinder.booking.entity.BookingDetail;
import io.github.hienpham0344.stayfinder.booking.repository.*;
import io.github.hienpham0344.stayfinder.common.enums.BookingStatus;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

@Service
@RequiredArgsConstructor
@Transactional
public class StayService {
    private final BookingRepository bookings;
    private final BookingDetailRepository details;
    private final StayRepository stays;
    private final BookingPolicy policy;
    private final BookingLifecycleService lifecycle;
    private final StayRefundService refunds;

    @PreAuthorize("hasRole('CUSTOMER')")
    public Quote quote(UUID id) {
        Booking booking = customerBooking(id);
        return view(booking, details.findByBookingId(id), null);
    }

    @PreAuthorize("hasRole('PARTNER')")
    public Quote partner(UUID id) {
        Booking booking = locked(id);
        return view(booking, details.findByBookingId(id), CurrentUser.require().id());
    }

    @PreAuthorize("hasRole('CUSTOMER')")
    public Quote cancel(UUID id, Cancel request) {
        Booking booking = customerBooking(id);
        var all = details.findByBookingId(id);
        var quote = view(booking, all, null);
        var selected = new HashSet<>(request.detailIds());
        var lines = quote.rooms().stream().filter(line -> selected.contains(line.detailId())).toList();
        if (lines.isEmpty() || lines.size() != request.detailIds().size()
                || lines.stream().anyMatch(line -> !line.actions().contains("CANCEL"))) {
            throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        }
        var total = lines.stream().map(Line::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (total.compareTo(request.refundAmount()) != 0) throw new BusinessException(ErrorCode.CONCURRENT_UPDATE);
        if (all.stream().allMatch(d -> selected.contains(d.getId()) || "CANCELLED".equals(d.getStayStatus()))) {
            lifecycle.cancelConfirmedLocked(booking);
        } else {
            for (var line : lines) cancelLine(booking, all, line, "CANCEL", null);
            finish(booking, all);
        }
        return view(booking, all, null);
    }

    @PreAuthorize("hasRole('PARTNER')")
    public Quote act(UUID id, Action request) {
        UUID partner = CurrentUser.require().id();
        Booking booking = locked(id);
        var all = details.findByBookingId(id);
        var line = view(booking, all, partner).rooms().stream()
                .filter(r -> r.detailId().equals(request.detailId())).findFirst().orElseThrow(StayService::missing);
        String action = request.action().name();
        if (!line.actions().contains(action)) throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        if (request.action() == PartnerAction.INCIDENT) {
            if (request.note() == null || request.note().isBlank()) throw new BusinessException(ErrorCode.VALIDATION_ERROR);
            cancelLine(booking, all, line, action, request.note().strip());
        } else {
            detail(all, line).setStayStatus(action);
            stays.record(id, line.detailId(), partner, action, null, BigDecimal.ZERO, policy.now());
        }
        finish(booking, all);
        return view(booking, all, partner);
    }

    private void finish(Booking booking, List<BookingDetail> all) {
        if (all.stream().allMatch(d -> "CANCELLED".equals(d.getStayStatus()))) {
            lifecycle.finishCancellation(booking, "PARTNER_INCIDENT", false);
        } else if (all.stream().noneMatch(d -> "EXPECTED".equals(d.getStayStatus()) || "IN".equals(d.getStayStatus()))) {
            lifecycle.complete(booking.getId());
        }
    }

    private void cancelLine(Booking booking, List<BookingDetail> all, Line line, String action, String note) {
        UUID id = booking.getId();
        if (line.amount().signum() > 0) refunds.request(id, line.detailId(), line.amount(), action);
        detail(all, line).setStayStatus("CANCELLED");
        stays.record(id, line.detailId(), CurrentUser.require().id(), action, note, line.amount(), policy.now());
    }

    private BookingDetail detail(List<BookingDetail> all, Line line) {
        return all.stream().filter(d -> d.getId().equals(line.detailId())).findFirst().orElseThrow(StayService::missing);
    }

    private Booking customerBooking(UUID id) {
        return bookings.findOwnedForPaymentUpdate(id, CurrentUser.require().id()).orElseThrow(StayService::missing);
    }

    private Booking locked(UUID id) {
        return bookings.findForPaymentUpdate(id).orElseThrow(StayService::missing);
    }

    private static BusinessException missing() { return new BusinessException(ErrorCode.BOOKING_NOT_FOUND); }

    private Quote view(Booking booking, List<BookingDetail> all, UUID partner) {
        var rooms = stays.rooms(booking.getId(), partner);
        if (rooms.isEmpty()) throw missing();
        Instant now = policy.now();
        boolean changing = stays.changing(booking.getId(), now);
        var amounts = StayAmounts.net(booking, all);
        List<Line> lines = new ArrayList<>();
        for (Room room : rooms) {
            var d = all.stream().filter(row -> row.getId().equals(room.id())).findFirst().orElseThrow(StayService::missing);
            List<String> actions = booking.getStatus() == BookingStatus.CONFIRMED && !changing
                    ? actions(d, now.atZone(policy.zone()).toLocalDateTime(), partner != null) : List.of();
            lines.add(new Line(room.id(), room.name(), d.getQuantity(), d.getCheckInDate(), d.getCheckOutDate(),
                    d.getStayStatus(), amounts.get(room.id()), actions));
        }
        return new Quote(changing, lines);
    }

    static List<String> actions(BookingDetail d, LocalDateTime now, boolean partner) {
        boolean expected = "EXPECTED".equals(d.getStayStatus());
        if (!partner) return expected && now.toLocalDate().isBefore(d.getCheckInDate()) ? List.of("CANCEL") : List.of();
        List<String> actions = new ArrayList<>();
        LocalDateTime deadline = d.getCheckOutDate().atTime(12, 0);
        if (expected && !now.isBefore(d.getCheckInDate().atTime(14, 0)) && now.isBefore(deadline)) actions.add("IN");
        if (expected && !now.isBefore(d.getCheckInDate().atTime(22, 0))) actions.add("ABSENT");
        if ("IN".equals(d.getStayStatus())) actions.add("OUT");
        if (expected || "IN".equals(d.getStayStatus())) actions.add("INCIDENT");
        return actions;
    }

    @PreAuthorize("hasRole('CUSTOMER')")
    @Transactional(readOnly = true)
    public List<Notice> guestNotices(int page) {
        return stays.notices(CurrentUser.require().id(), page);
    }

    @PreAuthorize("hasRole('ADMIN')")
    @Transactional(readOnly = true)
    public List<Notice> adminNotices(int page) {
        return stays.notices(null, page);
    }
}
