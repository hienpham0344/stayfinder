package io.github.hienpham0344.stayfinder.booking.service;

import io.github.hienpham0344.stayfinder.booking.repository.BookingRepository;
import io.github.hienpham0344.stayfinder.booking.repository.StayRepository;
import io.github.hienpham0344.stayfinder.common.enums.PaymentStatus;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.payment.entity.Payment;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentTransferReconciliation;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentTransferReconciliationRepository;
import io.github.hienpham0344.stayfinder.payment.service.PaymentCaseWriter;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.Comparator;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class StayRefundService {
    private final BookingRepository bookings;
    private final StayRepository stays;
    private final PaymentRepository payments;
    private final PaymentTransferReconciliationRepository reconciliations;
    private final PaymentCaseWriter writer;

    /** The reason must identify the operation, e.g. ROOM_CHANGE:<hold UUID>. */
    @Transactional
    public void request(UUID bookingId, UUID detailId, BigDecimal amount, String reason) {
        bookings.findForPaymentUpdate(bookingId).orElseThrow(() -> new BusinessException(ErrorCode.BOOKING_NOT_FOUND));
        if (reason == null || reason.isBlank() || reason.length() > 120 || amount == null
                || amount.signum() <= 0 || amount.stripTrailingZeros().scale() > 0
                || stays.rooms(bookingId, null).stream().noneMatch(r -> r.id().equals(detailId))) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        if ("ROOM_CHANGE".equals(reason)) reason = stays.changeReason(bookingId, detailId);
        BigDecimal previous = stays.allocated(bookingId, detailId, reason);
        if (previous.compareTo(amount) == 0) return;
        if (previous.signum() != 0) throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        BigDecimal remaining = amount;
        for (Payment payment : payments.findByBookingId(bookingId).stream()
                .filter(p -> p.getStatus() == PaymentStatus.SUCCESS)
                .sorted(Comparator.comparing(Payment::getId)).toList()) {
            UUID id = payment.getId();
            BigDecimal part = remaining.min(payment.getAmount().subtract(stays.reserved(id)));
            if (part.signum() <= 0) continue;
            UUID transfer = reconciliations.findAppliedByMatchedPaymentId(id)
                    .map(PaymentTransferReconciliation::getTransferId).orElse(null);
            var anomaly = writer.openStayRefund(bookingId, id, transfer, payment.getTransactionId(), part, detailId, reason);
            stays.allocate(bookingId, detailId, reason, id, anomaly.getId(), part);
            remaining = remaining.subtract(part);
            if (remaining.signum() == 0) return;
        }
        throw new BusinessException(ErrorCode.PAYMENT_CASE_INVALID_STATE);
    }
}
