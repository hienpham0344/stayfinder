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
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.postgresql.util.PSQLException;
import org.postgresql.util.PSQLState;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.DataAccessResourceFailureException;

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
    private final IncomingTransferFacts facts = facts("SF");
    private final PaymentTransferObservationRepository observations = mock(PaymentTransferObservationRepository.class);
    private final PaymentAnomalyRepository anomalies = mock(PaymentAnomalyRepository.class);
    private final PaymentCaseEventRepository events = mock(PaymentCaseEventRepository.class);
    private final IncomingTransferCaseService caseService = new IncomingTransferCaseService(
            projections, transfers, payments, new PaymentCaseWriter(anomalies, events, clock), clock);
    private final IncomingTransferIntakeService intakeService = new IncomingTransferIntakeService(
            transfers, observations, projections, caseService, clock);

    private IncomingTransferFacts facts(String code) {
        return new IncomingTransferFacts("SEPAY", "123", "77", "77", code, null, null, "123",
                null, BigDecimal.valueOf(500000), null, "WEBHOOK", "a".repeat(64), "{}");
    }

    private void arrangeLedgerTransfer(BigDecimal amount, String code) {
        PaymentIncomingTransfer transfer = new PaymentIncomingTransfer();
        transfer.setId(transferId);
        transfer.setProviderScope("123");
        transfer.setProviderTxId("77");
        transfer.setAccountNumber("123");
        transfer.setAmount(amount);
        transfer.setPaymentCode(code);
        when(transfers.findByProviderAndProviderScopeAndProviderTxId("SEPAY", "123", "77")).thenReturn(Optional.of(transfer));
        when(transfers.findById(transferId)).thenReturn(Optional.of(transfer));
        when(projections.findForUpdate(transferId)).thenReturn(Optional.of(projection));
        when(anomalies.saveAndFlush(any())).thenAnswer(call -> {
            PaymentAnomaly anomaly = call.getArgument(0);
            anomaly.setId(UUID.randomUUID());
            return anomaly;
        });
    }

    @Test
    void failedTxBRunsTxCAfterwardsAndWebhookStillSucceeds() {
        when(intake.record(facts)).thenReturn(new IncomingTransferIntakeService.IntakeResult(transferId, false));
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
        when(intake.record(facts)).thenReturn(new IncomingTransferIntakeService.IntakeResult(transferId, false));
        when(application.apply(transferId)).thenThrow(new IllegalStateException("deadlock"));

        assertEquals(transferId, coordinator.handle(facts));

        verify(cases).scheduleRetry(transferId);
        verify(cases, never()).recordCase(any(), any());
    }

    @Test
    void txCFailureFallsBackToRetryAndIntakeFailureSkipsApplication() {
        when(intake.record(facts)).thenReturn(new IncomingTransferIntakeService.IntakeResult(transferId, false));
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
    void transferWithoutCodePersistsNullAndOpensUnmatchedCase() {
        IncomingTransferFacts missingCode = facts(null);
        arrangeLedgerTransfer(missingCode.amount(), null);
        var flow = new IncomingTransferApplicationCoordinator(intakeService, tx, caseService, projections, clock);

        assertEquals(transferId, flow.handle(missingCode));

        verify(transfers).insertOnce(any(), eq("SEPAY"), eq("123"), eq("77"), eq("77"), isNull(),
                isNull(), isNull(), eq("123"), isNull(), eq(missingCode.amount()), isNull(), eq("WEBHOOK"),
                eq(missingCode.payloadHash()), eq(now));
        ArgumentCaptor<PaymentAnomaly> opened = ArgumentCaptor.forClass(PaymentAnomaly.class);
        verify(anomalies).saveAndFlush(opened.capture());
        assertEquals(PaymentCaseReason.UNMATCHED, opened.getValue().getCaseReason());
        assertEquals(missingCode.amount(), opened.getValue().getRefundDueAmount());
        assertEquals(PaymentTransferReconciliation.EXCEPTION, projection.getDisposition());
        verifyNoInteractions(payments, bookings);
    }

    @Test
    void settledTransferWithConflictingObservationOpensAuditedCaseWithoutRefundOrReapplication() {
        arrangeLedgerTransfer(BigDecimal.ONE, "SF");
        projection.setDisposition(PaymentTransferReconciliation.APPLIED);
        projection.setMatchedPaymentId(payment.getId());
        projection.setAppliedAmount(BigDecimal.ONE);
        var flow = new IncomingTransferApplicationCoordinator(intakeService, application, caseService, projections, clock);

        assertEquals(transferId, flow.handle(facts));

        verify(observations).insertOnce(any(), eq(transferId), eq("SEPAY"), eq("123"), eq("WEBHOOK"), eq("77"), eq(facts.payloadHash()),
                eq("{}"), eq(true), eq(now));
        verify(projections).insertRecorded(transferId, true, now);
        ArgumentCaptor<PaymentAnomaly> opened = ArgumentCaptor.forClass(PaymentAnomaly.class);
        verify(anomalies).saveAndFlush(opened.capture());
        PaymentAnomaly anomaly = opened.getValue();
        assertEquals(PaymentCaseReason.IDENTITY_CONFLICT, anomaly.getCaseReason());
        assertEquals(PaymentAnomaly.OPEN, anomaly.getCaseStatus());
        assertNull(anomaly.getRefundDueAmount());
        assertEquals(payment.getId(), anomaly.getPaymentId());
        assertEquals(PaymentTransferReconciliation.APPLIED, projection.getDisposition());
        assertEquals(BigDecimal.ONE, projection.getAppliedAmount());
        assertTrue(projection.isIdentityConflict());
        verify(events).save(argThat(event -> "IDENTITY_CONFLICT_DETECTED".equals(event.getAction())
                && anomaly.getId().equals(event.getAnomalyId())));
        verifyNoInteractions(application, payments, bookings);
    }

    @ParameterizedTest
    @ValueSource(strings = {PaymentAnomaly.DISMISSED, PaymentAnomaly.RESOLVED_MANUAL,
            PaymentAnomaly.REFUND_PENDING, PaymentAnomaly.REFUNDED})
    void identityConflictAuditsExistingCaseOncePerPayloadAndPreservesCaseAndRefund(String status) {
        arrangeLedgerTransfer(facts.amount(), "other-code");
        projection.setDisposition(PaymentTransferReconciliation.EXCEPTION);
        PaymentAnomaly existing = new PaymentAnomaly();
        existing.setId(UUID.randomUUID());
        existing.setCaseStatus(status);
        existing.setRefundDueAmount(BigDecimal.TEN);
        when(anomalies.findByTransferId(transferId)).thenReturn(Optional.of(existing));
        String evidence = "WEBHOOK:77:" + facts.payloadHash();
        when(events.existsByTransferIdAndActionAndEvidenceReference(transferId, "IDENTITY_CONFLICT_DETECTED", evidence))
                .thenReturn(false, true);

        assertTrue(intakeService.record(facts).identityConflict());
        assertTrue(intakeService.record(facts).identityConflict());

        verify(events).save(argThat(event -> "IDENTITY_CONFLICT_DETECTED".equals(event.getAction())
                && evidence.equals(event.getEvidenceReference()) && existing.getId().equals(event.getAnomalyId())));
        verify(anomalies).findByTransferId(transferId);
        verifyNoMoreInteractions(anomalies);
        assertEquals(status, existing.getCaseStatus());
        assertEquals(BigDecimal.TEN, existing.getRefundDueAmount());
        assertEquals(PaymentTransferReconciliation.EXCEPTION, projection.getDisposition());
    }

    @Test
    void observationOnlyIntakeDoesNotQueueApplicationOrOpenACaseEvenOnConflict() {
        arrangeLedgerTransfer(BigDecimal.ONE, "SF");

        assertTrue(intakeService.record(facts, true).identityConflict());

        verify(transfers).insertOnce(any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any());
        verify(observations).insertOnce(any(), eq(transferId), eq("SEPAY"), eq("123"), eq("WEBHOOK"), eq("77"), eq(facts.payloadHash()),
                eq("{}"), eq(true), eq(now));
        verifyNoInteractions(projections, anomalies, events, payments, bookings);
    }

    @Test
    @ExtendWith(OutputCaptureExtension.class)
    void intakeFailureReturns503AndLogsOnlySanitizedDiagnostic(CapturedOutput output) {
        String sensitiveDetail = "detail contains test bank account 0001234567";
        PSQLException cause = new PSQLException(sensitiveDetail, PSQLState.CHECK_VIOLATION);
        when(transfers.insertOnce(any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any()))
                .thenThrow(new DataAccessResourceFailureException("database rejected transfer payload", cause));

        assertEquals(ErrorCode.PAYMENT_INTAKE_UNAVAILABLE,
                assertThrows(BusinessException.class, () -> intakeService.record(facts)).getErrorCode());
        assertTrue(output.getAll().contains("diagnosticId="));
        assertTrue(output.getAll().contains("sqlState=23514"));
        assertTrue(output.getAll().contains("org.postgresql.util.PSQLException"));
        assertFalse(output.getAll().contains(sensitiveDetail));
        assertFalse(output.getAll().contains("database rejected transfer payload"));
    }
}
