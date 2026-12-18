package io.github.hienpham0344.stayfinder.payment.service;

import io.github.hienpham0344.stayfinder.booking.service.BookingPaymentOperations;
import io.github.hienpham0344.stayfinder.booking.service.BookingPaymentView;
import io.github.hienpham0344.stayfinder.common.enums.BookingStatus;
import io.github.hienpham0344.stayfinder.common.enums.PaymentStatus;
import io.github.hienpham0344.stayfinder.payment.entity.Payment;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentIncomingTransfer;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentTransferReconciliation;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentIncomingTransferRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentTransferReconciliationRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.util.UUID;

/**
 * Tx B. Lock order: payment_transfer_reconciliation -> room/booking (BookingPaymentOperations.findForUpdate) -> payments.
 * Business outcomes other than APPLIED are signalled with {@link TransferCaseException} so Tx B rolls back
 * completely and Tx C records the case.
 */
@Service
public class IncomingTransferApplicationService {
    public enum Outcome { APPLIED, ALREADY_SETTLED }

    private final PaymentTransferReconciliationRepository projections;
    private final PaymentIncomingTransferRepository transfers;
    private final PaymentRepository payments;
    private final BookingPaymentOperations bookings;
    private final PaymentCaseWriter caseWriter;
    private final Clock clock;

    public IncomingTransferApplicationService(PaymentTransferReconciliationRepository projections,
                                              PaymentIncomingTransferRepository transfers, PaymentRepository payments,
                                              BookingPaymentOperations bookings, PaymentCaseWriter caseWriter, Clock clock) {
        this.projections = projections; this.transfers = transfers; this.payments = payments;
        this.bookings = bookings; this.caseWriter = caseWriter; this.clock = clock;
    }

    @Transactional
    public Outcome apply(UUID transferId) {
        PaymentTransferReconciliation r = projections.findForUpdate(transferId).orElseThrow();
        if (!PaymentTransferReconciliation.RECORDED.equals(r.getDisposition())) return Outcome.ALREADY_SETTLED;
        PaymentIncomingTransfer t = transfers.findById(transferId).orElseThrow();
        BigDecimal amount = t.getAmount();
        String scopedKey = IncomingTransferFacts.scopedKey(t.getProviderScope(), t.getProviderTxId());
        if (r.isIdentityConflict()) throw new TransferCaseException(PaymentCaseReason.IDENTITY_CONFLICT, null, null, null);

        UUID paymentId;
        try {
            paymentId = PaymentCode.toId(t.getPaymentCode() == null ? "" : t.getPaymentCode());
        } catch (IllegalArgumentException exception) {
            throw new TransferCaseException(PaymentCaseReason.UNMATCHED, null, null, amount);
        }

        // Replay of a transfer already applied before H1 (raw id) or under the scoped key: no second refund/apply.
        Payment replay = payments.findByTransactionId(scopedKey)
                .or(() -> payments.findByTransactionId(t.getProviderTxId())).orElse(null);
        if (replay != null) {
            if (replay.getId().equals(paymentId) && replay.getStatus() == PaymentStatus.SUCCESS) {
                return markApplied(r, replay.getId(), amount);
            }
            throw new TransferCaseException(PaymentCaseReason.TRANSACTION_REUSED, paymentId, replay.getBookingId(), null);
        }

        UUID bookingId = payments.findBookingIdById(paymentId).orElse(null);
        if (bookingId == null) throw new TransferCaseException(PaymentCaseReason.UNMATCHED, null, null, amount);
        BookingPaymentView booking = bookings.findForUpdate(bookingId).orElse(null);
        if (booking == null) throw new TransferCaseException(PaymentCaseReason.UNMATCHED, paymentId, bookingId, amount);
        Payment payment = payments.findForUpdate(paymentId).orElseThrow(
                () -> new TransferCaseException(PaymentCaseReason.UNMATCHED, null, bookingId, amount));

        if (payment.getStatus() == PaymentStatus.SUCCESS) {
            throw new TransferCaseException(PaymentCaseReason.DUPLICATE_PAYMENT, paymentId, bookingId, amount);
        }
        if (payment.getStatus() != PaymentStatus.PENDING || booking.status() != BookingStatus.PENDING
                || booking.expiredAt(clock.instant())) {
            throw new TransferCaseException(PaymentCaseReason.LATE_PAYMENT, paymentId, bookingId, amount);
        }
        BigDecimal required = payment.getAmount();
        if (required == null || booking.totalPrice() == null || required.compareTo(booking.totalPrice()) != 0) {
            throw new TransferCaseException(PaymentCaseReason.BOOKING_CONFIRMATION_BLOCKED, paymentId, bookingId, amount);
        }
        if (amount.compareTo(required) < 0) { // each short transfer is refunded individually; payment stays PENDING
            throw new TransferCaseException(PaymentCaseReason.UNDERPAID, paymentId, bookingId, amount);
        }
        payment.setTransactionId(scopedKey);
        payment.setStatus(PaymentStatus.SUCCESS);
        try {
            payments.saveAndFlush(payment);
            bookings.confirm(bookingId);
        } catch (TransferCaseException exception) {
            throw exception;
        } catch (io.github.hienpham0344.stayfinder.common.exception.BusinessException exception) {
            throw new TransferCaseException(PaymentCaseReason.BOOKING_CONFIRMATION_BLOCKED, paymentId, bookingId, amount);
        } catch (org.springframework.dao.TransientDataAccessException exception) {
            throw exception;
        } catch (org.springframework.dao.DataIntegrityViolationException | jakarta.persistence.PersistenceException exception) {
            if (io.github.hienpham0344.stayfinder.common.exception.IntegrityViolationClassifier.classify(exception).isPresent()) {
                throw new TransferCaseException(PaymentCaseReason.BOOKING_CONFIRMATION_BLOCKED, paymentId, bookingId, amount);
            }
            throw exception;
        }
        BigDecimal excess = amount.subtract(required);
        Outcome outcome = markApplied(r, paymentId, required);
        if (excess.signum() > 0) caseWriter.open(t, PaymentCaseReason.OVERPAID, paymentId, bookingId, excess);
        return outcome;
    }

    private Outcome markApplied(PaymentTransferReconciliation r, UUID paymentId, BigDecimal applied) {
        r.setDisposition(PaymentTransferReconciliation.APPLIED);
        r.setMatchedPaymentId(paymentId);
        r.setAppliedAmount(applied);
        r.setAttemptCount(r.getAttemptCount() + 1);
        r.setUpdatedAt(clock.instant());
        projections.save(r);
        return Outcome.APPLIED;
    }
}
