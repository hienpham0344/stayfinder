package io.github.hienpham0344.stayfinder.payment;

import io.github.hienpham0344.stayfinder.booking.service.BookingPaymentOperations;
import io.github.hienpham0344.stayfinder.booking.service.BookingPaymentView;
import io.github.hienpham0344.stayfinder.common.enums.BookingStatus;
import io.github.hienpham0344.stayfinder.common.enums.PaymentStatus;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.payment.entity.*;
import io.github.hienpham0344.stayfinder.payment.repository.*;
import io.github.hienpham0344.stayfinder.payment.service.*;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class IncomingTransferApplicationTest {
    private final Instant now = Instant.parse("2030-06-01T00:00:00Z");
    private final Clock clock = Clock.fixed(now, ZoneOffset.UTC);
    private final PaymentTransferReconciliationRepository projections = mock(PaymentTransferReconciliationRepository.class);
    private final PaymentIncomingTransferRepository transfers = mock(PaymentIncomingTransferRepository.class);
    private final PaymentRepository payments = mock(PaymentRepository.class);
    private final BookingPaymentOperations bookings = mock(BookingPaymentOperations.class);
    private final PaymentCaseWriter caseWriter = mock(PaymentCaseWriter.class);
    private final IncomingTransferApplicationService tx = new IncomingTransferApplicationService(
            projections, transfers, payments, bookings, caseWriter, clock);

    private final UUID transferId = UUID.randomUUID();
    private final UUID bookingId = UUID.randomUUID();
    private final Payment payment = payment(500000);
    private final PaymentTransferReconciliation projection = projection();

    private Payment payment(long amount) {
        Payment p = new Payment();
        p.setId(UUID.randomUUID()); p.setBookingId(bookingId); p.setAmount(BigDecimal.valueOf(amount));
        p.setStatus(PaymentStatus.PENDING);
        return p;
    }

    private PaymentTransferReconciliation projection() {
        PaymentTransferReconciliation r = new PaymentTransferReconciliation();
        r.setTransferId(transferId); r.setDisposition(PaymentTransferReconciliation.RECORDED);
        r.setNextAttemptAt(now); r.setUpdatedAt(now); r.setIdentityVerified(true);
        return r;
    }

    private void arrange(long amount, BookingStatus status, Instant expiresAt) {
        PaymentIncomingTransfer t = new PaymentIncomingTransfer();
        t.setId(transferId); t.setProvider("SEPAY"); t.setProviderScope("123"); t.setProviderTxId("77");
        t.setPaymentCode(PaymentCode.fromId(payment.getId())); t.setAmount(BigDecimal.valueOf(amount));
        when(projections.findForUpdate(transferId)).thenReturn(Optional.of(projection));
        when(transfers.findById(transferId)).thenReturn(Optional.of(t));
        when(payments.findByTransactionId(any())).thenReturn(Optional.empty());
        when(payments.findBookingIdById(payment.getId())).thenReturn(Optional.of(bookingId));
        when(bookings.findForUpdate(bookingId)).thenReturn(Optional.of(
                new BookingPaymentView(bookingId, UUID.randomUUID(), BigDecimal.valueOf(500000), status, expiresAt)));
        when(payments.findForUpdate(payment.getId())).thenReturn(Optional.of(payment));
    }

    private TransferCaseException caseOf(Runnable r) { return assertThrows(TransferCaseException.class, r::run); }

    @Test
    void exactTransferConfirmsUnderCanonicalLockOrderAndWritesScopedKey() {
        arrange(500000, BookingStatus.PENDING, now.plusSeconds(60));

        assertEquals(IncomingTransferApplicationService.Outcome.APPLIED, tx.apply(transferId));

        InOrder order = inOrder(projections, bookings, payments);
        order.verify(projections).findForUpdate(transferId);
        order.verify(bookings).findForUpdate(bookingId);
        order.verify(payments).findForUpdate(payment.getId());
        verify(bookings).confirm(bookingId);
        assertEquals("SEPAY:123:77", payment.getTransactionId());
        assertEquals(PaymentStatus.SUCCESS, payment.getStatus());
        assertEquals(PaymentTransferReconciliation.APPLIED, projection.getDisposition());
        assertEquals(0, projection.getAppliedAmount().compareTo(BigDecimal.valueOf(500000)));
        verifyNoInteractions(caseWriter);
    }

    @Test
    void overpaymentConfirmsAndOpensExcessRefundCase() {
        arrange(620000, BookingStatus.PENDING, now.plusSeconds(60));

        tx.apply(transferId);

        verify(bookings).confirm(bookingId);
        assertEquals(0, projection.getAppliedAmount().compareTo(BigDecimal.valueOf(500000)));
        verify(caseWriter).open(any(), eq(PaymentCaseReason.OVERPAID), eq(payment.getId()), eq(bookingId), eq(BigDecimal.valueOf(120000)));
    }

    @Test
    void underpaymentIsRefundCaseAndPaymentStaysPending() {
        arrange(400000, BookingStatus.PENDING, now.plusSeconds(60));

        TransferCaseException e = caseOf(() -> tx.apply(transferId));

        assertEquals(PaymentCaseReason.UNDERPAID, e.reason());
        assertEquals(BigDecimal.valueOf(400000), e.refundDue());
        assertEquals(PaymentStatus.PENDING, payment.getStatus());
        verify(bookings, never()).confirm(any());
    }

    @Test
    void expiredHoldOrCancelledBookingIsLatePaymentWithFullRefund() {
        arrange(500000, BookingStatus.PENDING, now); // expiresAt == now: boundary is expired
        assertEquals(PaymentCaseReason.LATE_PAYMENT, caseOf(() -> tx.apply(transferId)).reason());
        arrange(500000, BookingStatus.CANCELLED, null);
        TransferCaseException e = caseOf(() -> tx.apply(transferId));
        assertEquals(PaymentCaseReason.LATE_PAYMENT, e.reason());
        assertEquals(BigDecimal.valueOf(500000), e.refundDue());
        verify(bookings, never()).confirm(any());
    }

    @Test
    void confirmationFailureBecomesBlockedCaseWithFullRefund() {
        arrange(500000, BookingStatus.PENDING, now.plusSeconds(60));
        doThrow(new BusinessException(ErrorCode.BOOKING_INVALID_STATE)).when(bookings).confirm(bookingId);

        TransferCaseException e = caseOf(() -> tx.apply(transferId));

        assertEquals(PaymentCaseReason.BOOKING_CONFIRMATION_BLOCKED, e.reason());
        assertEquals(BigDecimal.valueOf(500000), e.refundDue());
    }

    @Test
    void legacyReplayOfAlreadyPaidTransferIsAppliedWithoutRefundOrReconfirm() {
        arrange(500000, BookingStatus.CONFIRMED, null);
        payment.setStatus(PaymentStatus.SUCCESS);
        payment.setTransactionId("77"); // pre-H1 raw provider id
        when(payments.findByTransactionId("77")).thenReturn(Optional.of(payment));

        assertEquals(IncomingTransferApplicationService.Outcome.APPLIED, tx.apply(transferId));

        verify(bookings, never()).confirm(any());
        verifyNoInteractions(caseWriter);
        assertEquals(payment.getId(), projection.getMatchedPaymentId());
    }

    @Test
    void secondTransferForPaidPaymentAndUnknownCodesAreCases() {
        arrange(500000, BookingStatus.CONFIRMED, null);
        payment.setStatus(PaymentStatus.SUCCESS);
        assertEquals(PaymentCaseReason.DUPLICATE_PAYMENT, caseOf(() -> tx.apply(transferId)).reason());

        when(payments.findBookingIdById(payment.getId())).thenReturn(Optional.empty());
        assertEquals(PaymentCaseReason.UNMATCHED, caseOf(() -> tx.apply(transferId)).reason());
    }

    @Test
    void identityConflictAndSettledProjectionsAreNotApplied() {
        arrange(500000, BookingStatus.PENDING, now.plusSeconds(60));
        projection.setIdentityConflict(true);
        assertEquals(PaymentCaseReason.IDENTITY_CONFLICT, caseOf(() -> tx.apply(transferId)).reason());
        projection.setIdentityConflict(false);
        projection.setDisposition(PaymentTransferReconciliation.EXCEPTION);
        assertEquals(IncomingTransferApplicationService.Outcome.ALREADY_SETTLED, tx.apply(transferId));
        verify(bookings, never()).confirm(any());
    }

    // ---- coordinator (Tx A -> B -> C) ----
    private final IncomingTransferIntakeService intake = mock(IncomingTransferIntakeService.class);
    private final IncomingTransferApplicationService application = mock(IncomingTransferApplicationService.class);
    private final IncomingTransferCaseService cases = mock(IncomingTransferCaseService.class);
    private final IncomingTransferApplicationCoordinator coordinator = new IncomingTransferApplicationCoordinator(
            intake, application, cases, projections, clock);
    private final IncomingTransferFacts facts = new IncomingTransferFacts("SEPAY", "123", "77", "77", "SF", null, null, "123",
            null, BigDecimal.valueOf(500000), null, "WEBHOOK", "a".repeat(64), "{}");

    @Test
    void failedTxBRunsTxCAfterwardsAndWebhookStillSucceeds() {
        when(intake.record(facts)).thenReturn(transferId);
        TransferCaseException failure = new TransferCaseException(PaymentCaseReason.LATE_PAYMENT, null, null, BigDecimal.TEN);
        when(application.apply(transferId)).thenThrow(failure);

        assertEquals(transferId, coordinator.handle(facts));

        InOrder order = inOrder(intake, application, cases);
        order.verify(intake).record(facts);
        order.verify(application).apply(transferId);
        order.verify(cases).recordCase(transferId, failure);
    }

    @Test
    void unexpectedTxBFailureSchedulesRetryAndNeverFailsWebhook() {
        when(intake.record(facts)).thenReturn(transferId);
        when(application.apply(transferId)).thenThrow(new IllegalStateException("deadlock"));

        assertEquals(transferId, coordinator.handle(facts));

        verify(cases).scheduleRetry(transferId);
        verify(cases, never()).recordCase(any(), any());
    }

    @Test
    void txCFailureFallsBackToRetryAndIntakeFailureSkipsApplication() {
        when(intake.record(facts)).thenReturn(transferId);
        when(application.apply(transferId)).thenThrow(new TransferCaseException(PaymentCaseReason.UNMATCHED, null, null, null));
        doThrow(new IllegalStateException("db down")).when(cases).recordCase(eq(transferId), any());
        coordinator.handle(facts);
        verify(cases).scheduleRetry(transferId);

        IncomingTransferIntakeService down = mock(IncomingTransferIntakeService.class);
        when(down.record(facts)).thenThrow(new BusinessException(ErrorCode.PAYMENT_INTAKE_UNAVAILABLE));
        IncomingTransferApplicationService untouched = mock(IncomingTransferApplicationService.class);
        var c = new IncomingTransferApplicationCoordinator(down, untouched, cases, projections, clock);
        assertEquals(ErrorCode.PAYMENT_INTAKE_UNAVAILABLE, assertThrows(BusinessException.class, () -> c.handle(facts)).getErrorCode());
        verifyNoInteractions(untouched);
    }

    @Test
    void retryDueRedrivesRecordedTransfers() {
        UUID other = UUID.randomUUID();
        when(projections.findDueIds(eq(now), any())).thenReturn(List.of(transferId, other));
        assertEquals(2, coordinator.retryDue(10));
        verify(application).apply(transferId);
        verify(application).apply(other);
    }

    @Test
    void intakeServiceMapsAnyDatabaseFailureTo503() {
        PaymentIncomingTransferRepository repo = mock(PaymentIncomingTransferRepository.class);
        when(repo.insertOnce(any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any()))
                .thenThrow(new org.springframework.dao.DataAccessResourceFailureException("down"));
        var svc = new IncomingTransferIntakeService(repo, mock(PaymentTransferObservationRepository.class), projections, clock);
        assertEquals(ErrorCode.PAYMENT_INTAKE_UNAVAILABLE, assertThrows(BusinessException.class, () -> svc.record(facts)).getErrorCode());
    }

    @Test
    void intakeServiceRecordsLedgerObservationAndProjectionAndFlagsConflicts() {
        PaymentIncomingTransferRepository repo = mock(PaymentIncomingTransferRepository.class);
        PaymentTransferObservationRepository obs = mock(PaymentTransferObservationRepository.class);
        PaymentIncomingTransfer existing = new PaymentIncomingTransfer();
        existing.setId(transferId); existing.setAmount(BigDecimal.valueOf(1)); existing.setPaymentCode("SF"); existing.setAccountNumber("123");
        when(repo.findByProviderAndProviderScopeAndProviderTxId("SEPAY", "123", "77")).thenReturn(Optional.of(existing));
        when(projections.findForUpdate(transferId)).thenReturn(Optional.of(projection));
        var svc = new IncomingTransferIntakeService(repo, obs, projections, clock);

        assertEquals(transferId, svc.record(facts)); // same provider id, different amount => identity conflict

        verify(obs).insertOnce(any(), eq(transferId), eq("SEPAY"), eq("123"), eq("WEBHOOK"), eq("77"), eq(facts.payloadHash()),
                eq("{}"), eq(true), eq(now));
        verify(projections).insertRecorded(transferId, true, now);
        assertTrue(projection.isIdentityConflict());
    }
}
