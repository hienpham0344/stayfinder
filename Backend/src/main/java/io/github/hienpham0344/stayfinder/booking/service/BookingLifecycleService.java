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
    private final StayRepository stays;
    private final PaymentCaseWriter caseWriter;
    private final PaymentTransferReconciliationRepository reconciliations;

    public BookingLifecycleService(BookingRepository bookings, BookingDetailRepository details, PaymentRepository payments,
                                   BookingRewards rewards, BookingPolicy policy,
                                   io.github.hienpham0344.stayfinder.promotion.service.BookingPromotions promotions,
                                   PaymentCaseWriter caseWriter,
                                   PaymentTransferReconciliationRepository reconciliations, StayRepository stays) {
        this.stays = stays;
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
        var active = stayDetails.stream().filter(d -> !"CANCELLED".equals(d.getStayStatus())).toList();
        if (active.isEmpty() || stays.changing(booking.getId(), policy.now()) ||
                active.stream().anyMatch(d -> !"EXPECTED".equals(d.getStayStatus())
                        || !policy.today().isBefore(d.getCheckInDate()))) {
            throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        }
        var amounts = StayAmounts.net(booking, stayDetails);
        for (var d : active) {
            d.setStayStatus("CANCELLED");
            stays.record(booking.getId(), d.getId(), booking.getUserId(), "CANCEL", null, amounts.get(d.getId()), policy.now());
        }
        finishCancellation(booking, "USER_CANCELLED", true);
    }

    @Transactional
    public void finishSuspension(Booking booking) {
        if (booking.getStatus() == BookingStatus.PENDING) {
            cancelLocked(booking,"ACCOMMODATION_SUSPENSION");
        } else if (booking.getStatus() == BookingStatus.CONFIRMED) {
            finishCancellation(booking,"ACCOMMODATION_SUSPENSION",false);
        } else throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
    }

    void finishCancellation(Booking booking, String reason, boolean refundBalance) {
        details.flush();
        booking.setStatus(BookingStatus.CANCELLED);
        booking.setCancellationReason(reason);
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

        if (refundBalance) {
            List<Payment> succeeded = bookingPayments.stream()
                    .filter(p -> p.getStatus() == PaymentStatus.SUCCESS && p.getAmount() != null && p.getAmount().signum() > 0)
                    .sorted(Comparator.comparing(Payment::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                    .toList();
            for (Payment paid : succeeded) {
                BigDecimal remaining = paid.getAmount().subtract(stays.reserved(paid.getId()));
                if (remaining.signum() <= 0) continue;
                UUID transferId = reconciliations.findAppliedByMatchedPaymentId(paid.getId())
                                .map(PaymentTransferReconciliation::getTransferId).orElse(null);
                caseWriter.openBookingCancelledRefund(booking.getId(), paid.getId(), transferId,
                        paid.getTransactionId(), remaining);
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
        if (stays.isEmpty() || stays.stream().anyMatch(d -> !List.of("OUT","ABSENT","CANCELLED").contains(d.getStayStatus()))) return false;
        var amounts = StayAmounts.net(booking, stays);
        BigDecimal active = BigDecimal.ZERO;
        BigDecimal earned = BigDecimal.ZERO;
        for (var detail : stays) {
            if ("CANCELLED".equals(detail.getStayStatus())) continue;
            BigDecimal net = amounts.get(detail.getId());
            active = active.add(net);
            if ("OUT".equals(detail.getStayStatus())) earned = earned.add(net);
        }
        BigDecimal paid = BigDecimal.ZERO;
        for (Payment payment : payments.findByBookingId(id)) {
            if (payment.getStatus() == PaymentStatus.SUCCESS && payment.getAmount() != null) {
                paid = paid.add(payment.getAmount().subtract(this.stays.reserved(payment.getId())));
            }
        }
        if (paid.compareTo(active) != 0) return false;
        if (earned.signum() > 0) rewards.enqueueCompleted(booking.getUserId(), id, earned);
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
