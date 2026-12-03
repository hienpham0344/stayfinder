package io.github.hienpham0344.stayfinder.booking.service;

import io.github.hienpham0344.stayfinder.booking.entity.Booking;
import io.github.hienpham0344.stayfinder.booking.repository.*;
import io.github.hienpham0344.stayfinder.common.enums.*;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.payment.entity.Payment;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentRepository;
import io.github.hienpham0344.stayfinder.rewards.service.BookingRewards;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

@Service
public class BookingLifecycleService {
    /** Partners may push automatic completion back by at most this long from "now". */
    public static final Duration MAX_COMPLETION_DEFERRAL = Duration.ofHours(24);
    private final BookingRepository bookings;
    private final BookingDetailRepository details;
    private final PaymentRepository payments;
    private final BookingRewards rewards;
    private final BookingPolicy policy;
    private final io.github.hienpham0344.stayfinder.promotion.service.BookingPromotions promotions;
    public BookingLifecycleService(BookingRepository bookings, BookingDetailRepository details, PaymentRepository payments,
                                   BookingRewards rewards, BookingPolicy policy, io.github.hienpham0344.stayfinder.promotion.service.BookingPromotions promotions) {
        this.bookings=bookings; this.details=details; this.payments=payments; this.rewards=rewards; this.policy=policy; this.promotions=promotions;
    }
    /** @return true if the booking was expired by this call; false if it was no longer eligible. */
    @Transactional
    public boolean expire(UUID id) {
        var eligible = bookings.findForPaymentUpdate(id).filter(b -> b.getStatus()==BookingStatus.PENDING && policy.expired(b));
        eligible.ifPresent(b -> cancelLocked(b,"EXPIRED"));
        return eligible.isPresent();
    }
    /** Caller must hold the booking row lock. Also fails still-PENDING payments (canonical order: payment id asc). */
    @Transactional
    public void cancelLocked(Booking booking, String reason) {
        booking.setStatus(BookingStatus.CANCELLED); booking.setCancellationReason(reason);
        List<Payment> pending = payments.findByBookingId(booking.getId()).stream()
                .filter(p -> p.getStatus()==PaymentStatus.PENDING)
                .sorted(Comparator.comparing(Payment::getId, Comparator.nullsLast(Comparator.naturalOrder()))).toList();
        if (!pending.isEmpty()) {
            pending.forEach(p -> p.setStatus(PaymentStatus.FAILED));
            payments.saveAll(pending);
        }
        promotions.release(booking.getId(), booking.getPromotionId());
        rewards.release(booking.getId()); bookings.save(booking);
    }
    /**
     * Completes a paid, checked-out booking and enqueues its reward in the same transaction.
     * Reward crediting happens later (outbox) so it can never roll back COMPLETED.
     * @return true if completed by this call; false if not (or no longer) eligible.
     */
    @Transactional
    public boolean complete(UUID id) {
        Booking booking = bookings.findForPaymentUpdate(id).orElse(null);
        if (booking==null || booking.getStatus()!=BookingStatus.CONFIRMED || policy.completionDeferred(booking)) return false;
        var stays = details.findByBookingId(id);
        if (stays.isEmpty() || stays.stream().anyMatch(d -> d.getCheckOutDate()==null || d.getCheckOutDate().isAfter(policy.completedThrough()))) return false;
        BigDecimal paid = payments.findByBookingId(id).stream().filter(p -> p.getStatus()==PaymentStatus.SUCCESS)
                .map(p -> p.getAmount()==null?BigDecimal.ZERO:p.getAmount()).reduce(BigDecimal.ZERO,BigDecimal::add);
        if (booking.getTotalPrice()==null || booking.getTotalPrice().signum()<=0 || paid.compareTo(booking.getTotalPrice())!=0) return false;
        rewards.enqueueCompleted(booking.getUserId(),id,paid);
        booking.setStatus(BookingStatus.COMPLETED); bookings.save(booking);
        return true;
    }
    /** Partner deferral (L1 Option B). Caller (Wave 3) must already have verified partner ownership of the booking. */
    @Transactional
    public Booking deferCompletion(UUID bookingId, UUID actorId, Instant until, String reason) {
        Instant now = policy.now();
        if (until==null || !until.isAfter(now) || until.isAfter(now.plus(MAX_COMPLETION_DEFERRAL))
                || reason==null || reason.isBlank() || reason.length()>500 || actorId==null) throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        Booking booking = bookings.findForPaymentUpdate(bookingId).orElseThrow(() -> new BusinessException(ErrorCode.BOOKING_NOT_FOUND));
        if (booking.getStatus()!=BookingStatus.CONFIRMED) throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        booking.setCompletionDeferredUntil(until); booking.setCompletionDeferredAt(now);
        booking.setCompletionDeferredBy(actorId); booking.setCompletionDeferralReason(reason.strip());
        return bookings.save(booking);
    }
    // ---- admin (Wave 3 AdminJobService) ----
    @Transactional(readOnly=true)
    public Page<Booking> listQuarantined(Pageable pageable) { return bookings.findQuarantined(pageable); }
    /** @return true if a quarantined booking was reset for immediate retry. */
    @Transactional
    public boolean requeueQuarantined(UUID bookingId) { return bookings.requeueQuarantined(bookingId) > 0; }
}
