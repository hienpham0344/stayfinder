package io.github.hienpham0344.stayfinder.booking.service;

import io.github.hienpham0344.stayfinder.booking.entity.Booking;
import io.github.hienpham0344.stayfinder.booking.entity.BookingDetail;
import io.github.hienpham0344.stayfinder.booking.repository.*;
import io.github.hienpham0344.stayfinder.common.enums.*;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.payment.entity.Payment;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentTransferReconciliation;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentTransferReconciliationRepository;
import io.github.hienpham0344.stayfinder.payment.service.PaymentCaseWriter;
import io.github.hienpham0344.stayfinder.rewards.service.BookingRewards;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

@Service
public class BookingLifecycleService {
    /** Partners may push automatic completion back by at most 24h beyond the original check-out cutoff. */
    public static final Duration MAX_COMPLETION_DEFERRAL = Duration.ofHours(24);
    private final BookingRepository bookings;
    private final BookingDetailRepository details;
    private final PaymentRepository payments;
    private final BookingRewards rewards;
    private final BookingPolicy policy;
    private final io.github.hienpham0344.stayfinder.promotion.service.BookingPromotions promotions;
    private final PaymentCaseWriter caseWriter;
    private final PaymentTransferReconciliationRepository reconciliations;

    public BookingLifecycleService(BookingRepository bookings, BookingDetailRepository details, PaymentRepository payments,
                                   BookingRewards rewards, BookingPolicy policy, io.github.hienpham0344.stayfinder.promotion.service.BookingPromotions promotions) {
        this(bookings, details, payments, rewards, policy, promotions, null, null);
    }

    @Autowired
    public BookingLifecycleService(BookingRepository bookings, BookingDetailRepository details, PaymentRepository payments,
                                   BookingRewards rewards, BookingPolicy policy,
                                   io.github.hienpham0344.stayfinder.promotion.service.BookingPromotions promotions,
                                   PaymentCaseWriter caseWriter,
                                   PaymentTransferReconciliationRepository reconciliations) {
        this.bookings=bookings; this.details=details; this.payments=payments; this.rewards=rewards;
        this.policy=policy; this.promotions=promotions; this.caseWriter=caseWriter; this.reconciliations=reconciliations;
    }

    /** @return true if the booking was expired by this call; false if it was no longer eligible. */
    @Transactional
    public boolean expire(UUID id) {
        return expire(id, null);
    }

    @Transactional
    public boolean expire(UUID id, UUID claimToken) {
        var eligible = bookings.findForPaymentUpdate(id)
                .filter(b -> matchesLease(b, claimToken))
                .filter(b -> b.getStatus()==BookingStatus.PENDING && policy.expired(b));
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
     * Cancels a paid CONFIRMED booking strictly before check-in (today < checkIn in BookingPolicy timezone),
     * releases promotion/voucher usage, voids any pending reward outbox, and opens an actionable refund anomaly case.
     */
    @Transactional
    public void cancelConfirmedLocked(Booking booking) {
        if (booking.getStatus() != BookingStatus.CONFIRMED) {
            throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        }
        List<BookingDetail> stayDetails = details.findByBookingId(booking.getId());
        LocalDate today = policy.today();
        if (stayDetails.isEmpty() || stayDetails.stream().anyMatch(
                d -> d.getCheckInDate() == null || !today.isBefore(d.getCheckInDate()))) {
            throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE,
                    "Confirmed bookings can only be cancelled before the check-in date");
        }
        booking.setStatus(BookingStatus.CANCELLED);
        booking.setCancellationReason("USER_CANCELLED");
        List<Payment> bookingPayments = payments.findByBookingId(booking.getId());
        List<Payment> pending = bookingPayments.stream()
                .filter(p -> p.getStatus() == PaymentStatus.PENDING)
                .sorted(Comparator.comparing(Payment::getId, Comparator.nullsLast(Comparator.naturalOrder()))).toList();
        if (!pending.isEmpty()) {
            pending.forEach(p -> p.setStatus(PaymentStatus.FAILED));
            payments.saveAll(pending);
        }
        promotions.releaseConfirmed(booking.getId(), booking.getPromotionId());
        rewards.releaseConfirmed(booking.getId());
        bookings.saveAndFlush(booking);

        if (caseWriter != null) {
            List<Payment> succeeded = bookingPayments.stream()
                    .filter(p -> p.getStatus() == PaymentStatus.SUCCESS && p.getAmount() != null && p.getAmount().signum() > 0)
                    .sorted(Comparator.comparing(Payment::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                    .toList();
            for (Payment paid : succeeded) {
                UUID transferId = reconciliations == null ? null
                        : reconciliations.findAppliedByMatchedPaymentId(paid.getId())
                                .map(PaymentTransferReconciliation::getTransferId).orElse(null);
                caseWriter.openBookingCancelledRefund(booking.getId(), paid.getId(), transferId,
                        paid.getTransactionId(), paid.getAmount());
            }
        }
    }

    /**
     * Completes a paid, checked-out booking and enqueues its reward in the same transaction.
     * Reward crediting happens later (outbox) so it can never roll back COMPLETED.
     * @return true if completed by this call; false if not (or no longer) eligible.
     */
    @Transactional
    public boolean complete(UUID id) {
        return complete(id, null);
    }

    @Transactional
    public boolean complete(UUID id, UUID claimToken) {
        Booking booking = bookings.findForPaymentUpdate(id).orElse(null);
        if (booking==null || !matchesLease(booking, claimToken) || booking.getStatus()!=BookingStatus.CONFIRMED || policy.completionDeferred(booking)) return false;
        var stays = details.findByBookingId(id);
        if (stays.isEmpty() || stays.stream().anyMatch(d -> d.getCheckOutDate()==null || d.getCheckOutDate().isAfter(policy.completedThrough()))) return false;
        BigDecimal paid = payments.findByBookingId(id).stream().filter(p -> p.getStatus()==PaymentStatus.SUCCESS)
                .map(p -> p.getAmount()==null?BigDecimal.ZERO:p.getAmount()).reduce(BigDecimal.ZERO,BigDecimal::add);
        if (booking.getTotalPrice()==null || booking.getTotalPrice().signum()<=0 || paid.compareTo(booking.getTotalPrice())!=0) return false;
        rewards.enqueueCompleted(booking.getUserId(),id,paid);
        booking.setStatus(BookingStatus.COMPLETED); bookings.save(booking);
        return true;
    }

    private boolean matchesLease(Booking booking, UUID claimToken) {
        if (claimToken == null) return true;
        return claimToken.equals(booking.getLifecycleClaimToken())
                && booking.getLifecycleClaimUntil() != null
                && booking.getLifecycleClaimUntil().isAfter(policy.now());
    }

    /** Partner deferral (L1 Option B). Hard-capped at originalCheckOutCutoff + 24h (no rolling infinite deferral). */
    @Transactional
    public Booking deferCompletion(UUID bookingId, UUID actorId, Instant until, String reason) {
        Instant now = policy.now();
        if (until==null || !until.isAfter(now) || until.isAfter(now.plus(MAX_COMPLETION_DEFERRAL))
                || reason==null || reason.isBlank() || reason.length()>500 || actorId==null) throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        Booking booking = bookings.findForPaymentUpdate(bookingId).orElseThrow(() -> new BusinessException(ErrorCode.BOOKING_NOT_FOUND));
        if (booking.getStatus()!=BookingStatus.CONFIRMED) throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        List<BookingDetail> stayDetails = details.findByBookingId(bookingId);
        if (!stayDetails.isEmpty()) {
            LocalDate maxCheckOut = stayDetails.stream().map(BookingDetail::getCheckOutDate)
                    .filter(Objects::nonNull).max(Comparator.naturalOrder()).orElse(null);
            if (maxCheckOut != null) {
                Instant hardCeiling = policy.completionCutoff(maxCheckOut).plus(MAX_COMPLETION_DEFERRAL);
                if (!now.isBefore(hardCeiling) || until.isAfter(hardCeiling)) {
                    throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE,
                            "Completion deferral cannot exceed 24 hours past the original check-out cutoff");
                }
            }
        }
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
