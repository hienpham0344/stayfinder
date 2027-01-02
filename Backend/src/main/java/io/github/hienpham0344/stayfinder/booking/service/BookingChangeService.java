package io.github.hienpham0344.stayfinder.booking.service;

import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationLookup;
import io.github.hienpham0344.stayfinder.booking.entity.*;
import io.github.hienpham0344.stayfinder.booking.repository.*;
import io.github.hienpham0344.stayfinder.booking.repository.ChangeRepository.Hold;
import io.github.hienpham0344.stayfinder.common.enums.*;
import io.github.hienpham0344.stayfinder.common.exception.*;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentResponse;
import io.github.hienpham0344.stayfinder.payment.service.PaymentService;
import io.github.hienpham0344.stayfinder.room.entity.RoomSnapshot;
import io.github.hienpham0344.stayfinder.room.repository.RoomSnapshotRepository;
import io.github.hienpham0344.stayfinder.room.service.*;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.math.BigDecimal;
import java.util.*;

@Service @RequiredArgsConstructor
public class BookingChangeService {
    private final ChangeRepository changes;
    private final BookingRepository bookings;
    private final BookingDetailRepository details;
    private final RoomSnapshotRepository snapshots;
    private final RoomLookup rooms;
    private final AccommodationLookup stays;
    private final BookingPolicy policy;
    private final ObjectProvider<PaymentService> payments;
    private final StayRefundService refunds;

    public record Selection(@NotNull UUID detailId,@NotNull UUID roomId,@NotNull LocalDate checkIn,
                            @NotNull LocalDate checkOut,BigDecimal expectedDelta, UUID expectedSnapshotId) {}
    public record Result(String status,UUID detailId,UUID snapshotId,String roomName,LocalDate checkIn,
                         LocalDate checkOut,BigDecimal subtotal,BigDecimal delta,Instant expiresAt,PaymentResponse payment) {}

    private Booking owned(UUID id,boolean lock) {
        UUID user=CurrentUser.require().id();
        return (lock?bookings.findOwnedForPaymentUpdate(id,user):bookings.findByIdAndUserId(id,user))
                .orElseThrow(()->new BusinessException(ErrorCode.BOOKING_NOT_FOUND));
    }

    @Transactional
    public Result change(UUID id,Selection s,boolean commit) {
        owned(id,false);
        var target=(commit?rooms.findBookingViewForUpdate(s.roomId()):rooms.findBookingView(s.roomId()))
                .orElseThrow(()->new BusinessException(ErrorCode.ROOM_NOT_AVAILABLE));
        Booking booking=owned(id,commit);
        var d=details.findById(s.detailId()).filter(line->line.getBookingId().equals(id))
                .orElseThrow(()->new BusinessException(ErrorCode.BOOKING_NOT_FOUND));
        if (commit) changes.expire(id,policy.now());
        if (booking.getStatus()!=BookingStatus.CONFIRMED || !"EXPECTED".equals(d.getStayStatus())
                || !d.getCheckInDate().isAfter(policy.today()) || changes.active(id,policy.now()).isPresent())
            throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        var old=snapshots.findById(d.getRoomSnapshotId()).orElseThrow();
        long nights=ChronoUnit.DAYS.between(s.checkIn(),s.checkOut());
        if (!s.checkIn().isAfter(policy.today()) || nights<1 || nights>365
                || (old.getRoomId().equals(s.roomId()) && s.checkIn().equals(d.getCheckInDate()) && s.checkOut().equals(d.getCheckOutDate())))
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        if (target.status()!=RoomStatus.AVAILABLE || target.capacity()==null || target.capacity()<d.getGuests()
                || target.price()==null || target.price().signum()<=0
                || !stays.snapshotBelongsToAccommodation(d.getAccommodationSnapshotId(),target.accommodationId())
                || stays.findBookingView(target.accommodationId()).isEmpty()
                || changes.occupied(s.roomId(),d.getId(),s.checkIn(),s.checkOut(),policy.now()))
            throw new BusinessException(ErrorCode.ROOM_NOT_AVAILABLE);
        BigDecimal subtotal=details.customTotals(List.of(target.id()),s.checkIn(),s.checkOut()).stream()
                .map(BookingDetailRepository.RoomTotal::getTotal).findFirst()
                .orElseGet(() -> target.price().multiply(BigDecimal.valueOf(nights)));
        BigDecimal delta=subtotal.subtract(d.getSubtotal());
        // Preserve the original discount allocated to this unit only.
        if ((d.getNetAmount()==null?booking.getTotalPrice():d.getNetAmount()).add(delta).signum()<=0
                || booking.getSubtotal().add(delta).compareTo(BigDecimal.valueOf(Long.MAX_VALUE))>0)
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        if (!commit) return new Result("QUOTE",d.getId(),old.getId(),target.name(),s.checkIn(),s.checkOut(),subtotal,delta,null,null);
        if (!old.getId().equals(s.expectedSnapshotId()) || s.expectedDelta()==null || delta.compareTo(s.expectedDelta())!=0)
            throw new BusinessException(ErrorCode.CONCURRENT_UPDATE);
        RoomSnapshot snapshot=new RoomSnapshot();
        snapshot.setRoomId(target.id()); snapshot.setName(target.name());
        snapshot.setPrice(subtotal.divide(BigDecimal.valueOf(nights),0,java.math.RoundingMode.HALF_UP));
        snapshot.setDescription(target.description()); snapshot=snapshots.saveAndFlush(snapshot);
        boolean cheaper=delta.signum()<0;
        Instant deadline=cheaper?Instant.parse("9999-12-31T00:00:00Z"):policy.newExpiry();
        Hold hold=new Hold(UUID.randomUUID(),id,d.getId(),target.id(),snapshot.getId(),s.checkIn(),s.checkOut(),
                delta,subtotal,deadline,cheaper?"REFUND_PENDING":"PENDING",null);
        changes.save(hold,old.getId(),d.getCheckInDate(),d.getCheckOutDate(),policy.now());
        PaymentResponse payment=null;
        if (cheaper) {
            var before=changes.refunds(id);
            refunds.request(id,d.getId(),delta.negate(),"ROOM_CHANGE");
            var created=changes.refunds(id);
            created.removeAll(before);
            if (created.isEmpty()) throw new BusinessException(ErrorCode.PAYMENT_CASE_INVALID_STATE);
            created.forEach(a->changes.linkRefund(hold.id(),a));
        } else if(delta.signum()>0) {
            payment=payments.getObject().create(id,null);
            if (payment.amount().compareTo(delta)!=0) throw new BusinessException(ErrorCode.CONCURRENT_UPDATE);
            details.flush();
            changes.linkPayment(hold.id(),payment.id());
        } else apply(booking,hold);
        return new Result(delta.signum()==0?"APPLIED":hold.status(),d.getId(),snapshot.getId(),target.name(),
                s.checkIn(),s.checkOut(),subtotal,delta,payment==null?null:deadline,payment);
    }

    @Transactional(readOnly=true)
    public Result current(UUID id) {
        owned(id,false);
        return changes.active(id,policy.now()).map(h->new Result(h.status(),h.detailId(),h.snapshotId(),
                snapshots.findById(h.snapshotId()).orElseThrow().getName(),h.checkIn(),h.checkOut(),h.subtotal(),h.delta(),
                h.paymentId()==null?null:h.expires(),h.paymentId()==null?null:payments.getObject().pending(id))).orElse(null);
    }

    @EventListener
    public void refundCompleted(ChangeRefundCompleted event) {
        if(event.bookingId()==null) return;
        var pending=changes.active(event.bookingId(),policy.now()).filter(h->"REFUND_PENDING".equals(h.status()));
        if(pending.isEmpty()) return;
        Hold h=pending.get();
        rooms.findBookingViewForUpdate(h.roomId()).orElseThrow();
        Booking b=bookings.findForPaymentUpdate(event.bookingId()).orElseThrow();
        if(changes.refunded(h.id(),event.anomalyId())) apply(b,h);
    }

    void paid(Booking booking) {
        changes.active(booking.getId(),policy.now()).filter(h->"PENDING".equals(h.status())).ifPresent(h->{
            if(!changes.paid(h)) throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
            apply(booking,h);
        });
    }

    private void apply(Booking booking,Hold hold) {
        if(booking.getStatus()!=BookingStatus.CONFIRMED || !hold.expires().isAfter(policy.now()))
            throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        changes.apply(hold,policy.now());
        booking.setSubtotal(booking.getSubtotal().add(hold.delta()));
        booking.setTotalPrice(booking.getTotalPrice().add(hold.delta()));
        bookings.saveAndFlush(booking);
    }
}
