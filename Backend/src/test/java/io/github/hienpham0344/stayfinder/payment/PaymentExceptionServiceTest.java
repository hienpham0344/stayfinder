package io.github.hienpham0344.stayfinder.payment;

import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentCaseCommands.*;
import io.github.hienpham0344.stayfinder.payment.entity.*;
import io.github.hienpham0344.stayfinder.payment.repository.*;
import io.github.hienpham0344.stayfinder.payment.service.PaymentExceptionService;
import io.github.hienpham0344.stayfinder.booking.service.ChangeRefundCompleted;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.test.util.ReflectionTestUtils;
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
import static org.mockito.AdditionalAnswers.returnsFirstArg;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.*;

class PaymentExceptionServiceTest {
    private final Instant now = Instant.parse("2030-06-01T00:00:00Z");
    private final PaymentAnomalyRepository anomalies = mock(PaymentAnomalyRepository.class);
    private final PaymentIncomingTransferRepository transfers = mock(PaymentIncomingTransferRepository.class);
    private final PaymentTransferReconciliationRepository projections = mock(PaymentTransferReconciliationRepository.class);
    private final PaymentRefundRepository refunds = mock(PaymentRefundRepository.class);
    private final PaymentCaseEventRepository events = mock(PaymentCaseEventRepository.class);
    private final PaymentExceptionService service = new PaymentExceptionService(anomalies, transfers, projections, refunds, events,
            Clock.fixed(now, ZoneOffset.UTC));
    private final UUID admin = UUID.randomUUID();
    private final UUID transferId = UUID.randomUUID();
    private final PaymentAnomaly anomaly = anomaly();

    private PaymentAnomaly anomaly() {
        PaymentAnomaly a = new PaymentAnomaly();
        a.setId(UUID.randomUUID()); a.setTransferId(transferId); a.setCaseReason("UNDERPAID"); a.setReason("UNDERPAID");
        a.setCaseStatus(PaymentAnomaly.OPEN); a.setRefundDueAmount(BigDecimal.valueOf(400000)); a.setVersion(3L);
        a.setAmount(BigDecimal.valueOf(400000)); a.setCreatedAt(now);
        return a;
    }

    {
        when(anomalies.findForUpdate(anomaly.getId())).thenReturn(Optional.of(anomaly));
        when(anomalies.findById(anomaly.getId())).thenReturn(Optional.of(anomaly));
        when(anomalies.saveAndFlush(any())).then(returnsFirstArg());
        when(refunds.saveAndFlush(any())).then(returnsFirstArg());
        when(events.save(any())).then(returnsFirstArg());
        when(events.findByRequestId(any())).thenReturn(Optional.empty());
        when(refunds.findByAnomalyId(anomaly.getId())).thenReturn(Optional.empty());
    }

    private CaseActionCommand dismiss(long version) {
        return new CaseActionCommand(UUID.randomUUID(), version, CaseAction.DISMISS, " not ours ", null, null);
    }

    @Test
    void staleVersionIsConcurrentUpdateAndChangesNothing() {
        BusinessException e = assertThrows(BusinessException.class, () -> service.act(anomaly.getId(), admin, dismiss(2)));
        assertEquals(ErrorCode.CONCURRENT_UPDATE, e.getErrorCode());
        assertEquals(PaymentAnomaly.OPEN, anomaly.getCaseStatus());
        verify(events, never()).save(any());
    }

    @Test
    void dismissWritesAppendOnlyEventWithActorAndRequestHash() {
        anomaly.setRefundDueAmount(null);
        CaseActionCommand cmd = dismiss(3);
        var view = service.act(anomaly.getId(), admin, cmd);

        assertEquals(PaymentAnomaly.DISMISSED, view.caseStatus());
        ArgumentCaptor<PaymentCaseEvent> captor = ArgumentCaptor.forClass(PaymentCaseEvent.class);
        verify(events).save(captor.capture());
        PaymentCaseEvent e = captor.getValue();
        assertEquals(admin, e.getActorId());
        assertEquals("not ours", e.getResolutionNote());
        assertEquals(PaymentAnomaly.OPEN, e.getPreviousStatus());
        assertEquals(cmd.requestId(), e.getRequestId());
        assertEquals(64, e.getRequestHash().length());
    }

    @Test
    void dismissIsBlockedWhenUnresolvedRefundObligationExists() {
        assertEquals(ErrorCode.PAYMENT_CASE_INVALID_STATE,
                assertThrows(BusinessException.class, () -> service.act(anomaly.getId(), admin, dismiss(3))).getErrorCode());
        assertEquals(PaymentAnomaly.OPEN, anomaly.getCaseStatus());
        verify(events, never()).save(any());
    }

    @Test
    void sameRequestIdReplaysButDifferentPayloadConflicts() {
        anomaly.setRefundDueAmount(null);
        CaseActionCommand cmd = dismiss(3);
        service.act(anomaly.getId(), admin, cmd);
        anomaly.setVersion(4L); // simulate JPA @Version increment after first commit
        PaymentCaseEvent saved = captureEvent();
        when(events.findByRequestId(cmd.requestId())).thenReturn(Optional.of(saved));

        service.act(anomaly.getId(), admin, cmd); // replay under row lock even after version bumped: no second event
        verify(events, times(1)).save(any());
        CaseActionCommand changed = new CaseActionCommand(cmd.requestId(), 3, CaseAction.DISMISS, "other note", null, null);
        assertEquals(ErrorCode.RESOURCE_CONFLICT,
                assertThrows(BusinessException.class, () -> service.act(anomaly.getId(), admin, changed)).getErrorCode());
    }

    private PaymentCaseEvent captureEvent() {
        ArgumentCaptor<PaymentCaseEvent> c = ArgumentCaptor.forClass(PaymentCaseEvent.class);
        verify(events, atLeastOnce()).save(c.capture());
        return c.getValue();
    }

    @Test
    void legacyAndClosedCasesRejectActionsAndCommandsNeedNote() {
        anomaly.setCaseStatus(PaymentAnomaly.REFUNDED);
        assertEquals(ErrorCode.PAYMENT_CASE_INVALID_STATE,
                assertThrows(BusinessException.class, () -> service.act(anomaly.getId(), admin, dismiss(3))).getErrorCode());
        anomaly.setCaseStatus(PaymentAnomaly.OPEN);
        assertEquals(ErrorCode.VALIDATION_ERROR, assertThrows(BusinessException.class, () -> service.act(anomaly.getId(), admin,
                new CaseActionCommand(UUID.randomUUID(), 3, CaseAction.DISMISS, "  ", null, null))).getErrorCode());
        assertEquals(ErrorCode.VALIDATION_ERROR, assertThrows(BusinessException.class, () -> service.act(anomaly.getId(), admin,
                new CaseActionCommand(UUID.randomUUID(), 3, CaseAction.RESOLVE_MANUAL, "ok", null, null))).getErrorCode());
    }

    @Test
    void refundLifecycleRequiresEachStageAndReplaysCompletionOnce() {
        ApplicationEventPublisher publisher = mock(ApplicationEventPublisher.class);
        ReflectionTestUtils.setField(service, "publisher", publisher);
        anomaly.setBookingId(UUID.randomUUID());
        var refund = service.createRefund(anomaly.getId(), admin, new CreateRefundCommand(UUID.randomUUID(), 3, "refund it", "ticket-1"));
        assertEquals(PaymentRefund.REQUESTED, refund.status());
        assertEquals(BigDecimal.valueOf(400000), refund.amount());
        assertEquals(PaymentAnomaly.REFUND_PENDING, anomaly.getCaseStatus());

        PaymentRefund stored = new PaymentRefund();
        stored.setId(UUID.randomUUID()); stored.setAnomalyId(anomaly.getId()); stored.setAmount(refund.amount());
        stored.setStatus(PaymentRefund.REQUESTED); stored.setVersion(0L); stored.setRequestedBy(admin);
        when(refunds.findForUpdate(stored.getId())).thenReturn(Optional.of(stored));
        when(refunds.findById(stored.getId())).thenReturn(Optional.of(stored));

        UUID id = stored.getId();
        var transfer = new CompleteRefundCommand(UUID.randomUUID(), 1, " BANK-2 ", "sent", null);
        var premature = new CompleteRefundCommand(UUID.randomUUID(), 0, "BANK-2", "paid", null);
        assertEquals(ErrorCode.PAYMENT_CASE_INVALID_STATE, assertThrows(BusinessException.class,
                () -> service.completeRefund(id, admin, premature)).getErrorCode());
        assertThrows(BusinessException.class, () -> service.recordRefundTransfer(id, admin, premature));
        var approval = new CreateRefundCommand(UUID.randomUUID(), 0, "reviewed", null);
        assertEquals(PaymentRefund.APPROVED, service.approveRefund(id, admin, approval).status());
        stored.setVersion(1L);
        assertEquals(ErrorCode.CONCURRENT_UPDATE, assertThrows(BusinessException.class,
                () -> service.approveRefund(id, admin, new CreateRefundCommand(UUID.randomUUID(), 0, "stale", null))).getErrorCode());
        when(refunds.existsByRefundReference("BANK-1")).thenReturn(true);
        assertEquals(ErrorCode.RESOURCE_CONFLICT, assertThrows(BusinessException.class,
                () -> service.recordRefundTransfer(id, admin,
                        new CompleteRefundCommand(UUID.randomUUID(), 1, "BANK-1", "sent", null))).getErrorCode());
        var recorded = service.recordRefundTransfer(id, admin, transfer);
        assertEquals(PaymentRefund.TRANSFER_RECORDED, recorded.status());
        assertEquals("BANK-2", recorded.refundReference());
        assertNull(recorded.settledAt());
        assertEquals(PaymentAnomaly.REFUND_PENDING, anomaly.getCaseStatus());
        verifyNoInteractions(publisher);
        stored.setVersion(2L);
        assertEquals(ErrorCode.RESOURCE_CONFLICT, assertThrows(BusinessException.class,
                () -> service.completeRefund(id, admin,
                        new CompleteRefundCommand(UUID.randomUUID(), 2, "BANK-3", "paid", null))).getErrorCode());
        var completion = new CompleteRefundCommand(UUID.randomUUID(), 2, "BANK-2", "paid", null);
        var done = service.completeRefund(id, admin, completion);
        assertEquals(PaymentRefund.SUCCEEDED, done.status());
        assertEquals(PaymentAnomaly.REFUNDED, anomaly.getCaseStatus());
        assertNotNull(done.settledAt());
        ArgumentCaptor<PaymentCaseEvent> audit = ArgumentCaptor.forClass(PaymentCaseEvent.class);
        verify(events, times(4)).save(audit.capture());
        assertEquals(List.of("REFUND_REQUESTED", "REFUND_APPROVED", "REFUND_TRANSFER_RECORDED", "REFUND_COMPLETED"),
                audit.getAllValues().stream().map(PaymentCaseEvent::getAction).toList());
        assertEquals("BANK-2", audit.getAllValues().get(2).getRefundReference());
        when(events.findByRequestId(completion.requestId())).thenReturn(Optional.of(audit.getValue()));
        stored.setVersion(3L);
        assertEquals(PaymentRefund.SUCCEEDED, service.completeRefund(id, admin, completion).status());
        assertEquals(ErrorCode.RESOURCE_CONFLICT, assertThrows(BusinessException.class,
                () -> service.completeRefund(id, admin,
                        new CompleteRefundCommand(completion.requestId(), 2, "BANK-2", "changed", null))).getErrorCode());
        verify(publisher).publishEvent(new ChangeRefundCompleted(anomaly.getBookingId(), anomaly.getId()));
        verify(events, times(4)).save(any());
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource({
            "BOOKING_CANCELLED_REFUND,400000,REFUNDED",
            "BOOKING_CANCELLED_REFUND,500000,SUCCESS",
            "BOOKING_STAY_REFUND,500000,SUCCESS",
            "BOOKING_STAY_REFUND,400000,REFUNDED",
            "OVERPAID,300000,SUCCESS"
    })
    void identityConflictBlocksRefundAndOnlyFullBookingRefundReversesPayment(
            String reason, long paid, String expectedStatus) {
        anomaly.setCaseReason(reason);
        PaymentRepository paymentRepo = mock(PaymentRepository.class);
        PaymentExceptionService withPayments = new PaymentExceptionService(
                anomalies, transfers, projections, refunds, events, paymentRepo, Clock.fixed(now, ZoneOffset.UTC));
        PaymentTransferReconciliation conflictProj = proj(transferId, PaymentTransferReconciliation.EXCEPTION);
        conflictProj.setIdentityConflict(true);
        when(projections.findById(transferId)).thenReturn(Optional.of(conflictProj));
        assertEquals(ErrorCode.PAYMENT_CASE_INVALID_STATE,
                assertThrows(BusinessException.class, () -> withPayments.createRefund(
                        anomaly.getId(), admin, new CreateRefundCommand(UUID.randomUUID(), 3, "blocked", null))).getErrorCode());

        conflictProj.setIdentityConflict(false);
        UUID paymentId = UUID.randomUUID();
        anomaly.setPaymentId(paymentId);
        Payment payment = new Payment();
        payment.setId(paymentId);
        payment.setAmount(BigDecimal.valueOf(paid));
        payment.setStatus(io.github.hienpham0344.stayfinder.common.enums.PaymentStatus.SUCCESS);
        when(paymentRepo.findForUpdate(paymentId)).thenReturn(Optional.of(payment));
        when(paymentRepo.saveAndFlush(any())).then(returnsFirstArg());
        when(refunds.sumSettledBookingRefunds(paymentId)).thenReturn(BigDecimal.valueOf(400000));

        var created = withPayments.createRefund(anomaly.getId(), admin,
                new CreateRefundCommand(UUID.randomUUID(), 3, "approved refund", "EV-1"));
        PaymentRefund stored = new PaymentRefund();
        stored.setId(UUID.randomUUID()); stored.setAnomalyId(anomaly.getId()); stored.setAmount(created.amount());
        stored.setStatus(PaymentRefund.REQUESTED); stored.setVersion(0L); stored.setRequestedBy(admin);
        when(refunds.findForUpdate(stored.getId())).thenReturn(Optional.of(stored));
        when(refunds.findById(stored.getId())).thenReturn(Optional.of(stored));

        withPayments.approveRefund(stored.getId(), admin,
                new CreateRefundCommand(UUID.randomUUID(), 0, "approved", null));
        withPayments.recordRefundTransfer(stored.getId(), admin,
                new CompleteRefundCommand(UUID.randomUUID(), 0, "REF-TX-99", "sent", null));
        verifyNoInteractions(paymentRepo);
        withPayments.completeRefund(stored.getId(), admin,
                new CompleteRefundCommand(UUID.randomUUID(), 0, "REF-TX-99", "refund settled", "EV-2"));
        assertEquals(expectedStatus, payment.getStatus().name());
        verify(paymentRepo, times("REFUNDED".equals(expectedStatus) ? 1 : 0)).saveAndFlush(payment);
    }

    @Test
    void cannotRefundTwiceOrWithoutDueAmount() {
        when(refunds.findByAnomalyId(anomaly.getId())).thenReturn(Optional.of(new PaymentRefund()));
        assertEquals(ErrorCode.PAYMENT_CASE_INVALID_STATE, assertThrows(BusinessException.class, () -> service.createRefund(anomaly.getId(),
                admin, new CreateRefundCommand(UUID.randomUUID(), 3, "again", null))).getErrorCode());
        when(refunds.findByAnomalyId(anomaly.getId())).thenReturn(Optional.empty());
        anomaly.setRefundDueAmount(null);
        assertEquals(ErrorCode.PAYMENT_CASE_INVALID_STATE, assertThrows(BusinessException.class, () -> service.createRefund(anomaly.getId(),
                admin, new CreateRefundCommand(UUID.randomUUID(), 3, "none due", null))).getErrorCode());
    }

    // ---- LINK_DUPLICATE ----
    private final UUID originalId = UUID.randomUUID();

    private PaymentTransferReconciliation proj(UUID id, String disposition) {
        PaymentTransferReconciliation r = new PaymentTransferReconciliation();
        r.setTransferId(id); r.setDisposition(disposition); r.setAppliedAmount(BigDecimal.ZERO);
        return r;
    }

    private PaymentIncomingTransfer transfer(UUID id, String scope) {
        PaymentIncomingTransfer t = new PaymentIncomingTransfer();
        t.setId(id); t.setProvider("SEPAY"); t.setProviderScope(scope);
        return t;
    }

    private void arrangeLink(PaymentTransferReconciliation dup, PaymentTransferReconciliation orig, String origScope) {
        when(projections.lockAllOrdered(anyCollection())).thenReturn(List.of(dup, orig));
        when(transfers.findById(transferId)).thenReturn(Optional.of(transfer(transferId, "123")));
        when(transfers.findById(originalId)).thenReturn(Optional.of(transfer(originalId, origScope)));
    }

    private CaseActionCommand link() {
        return new CaseActionCommand(UUID.randomUUID(), 3, CaseAction.LINK_DUPLICATE, "same bank tx", null, originalId);
    }

    @Test
    void linkDuplicateLocksProjectionsThenCaseAndMarksDuplicate() {
        PaymentTransferReconciliation dup = proj(transferId, PaymentTransferReconciliation.EXCEPTION);
        arrangeLink(dup, proj(originalId, PaymentTransferReconciliation.APPLIED), "123");

        var view = service.act(anomaly.getId(), admin, link());

        InOrder order = inOrder(projections, anomalies);
        order.verify(projections).lockAllOrdered(anyCollection());
        order.verify(anomalies).findForUpdate(anomaly.getId());
        assertEquals(PaymentTransferReconciliation.DUPLICATE, dup.getDisposition());
        assertEquals(originalId, dup.getDuplicateOf());
        assertEquals(PaymentAnomaly.RESOLVED_MANUAL, view.caseStatus());
        assertEquals(originalId, captureEvent().getRelatedTransferId());
    }

    @Test
    void linkDuplicateRejectsScopeMismatchChainsSelfAndMoneyMoved() {
        PaymentTransferReconciliation dup = proj(transferId, PaymentTransferReconciliation.EXCEPTION);
        arrangeLink(dup, proj(originalId, PaymentTransferReconciliation.APPLIED), "other-scope");
        assertEquals(ErrorCode.VALIDATION_ERROR, assertThrows(BusinessException.class, () -> service.act(anomaly.getId(), admin, link())).getErrorCode());

        arrangeLink(dup, proj(originalId, PaymentTransferReconciliation.DUPLICATE), "123"); // original is itself a duplicate: chain
        assertEquals(ErrorCode.PAYMENT_CASE_INVALID_STATE, assertThrows(BusinessException.class, () -> service.act(anomaly.getId(), admin, link())).getErrorCode());

        arrangeLink(dup, proj(originalId, PaymentTransferReconciliation.APPLIED), "123");
        when(projections.existsByDuplicateOf(transferId)).thenReturn(true); // duplicate side already an original: chain/cycle
        assertEquals(ErrorCode.PAYMENT_CASE_INVALID_STATE, assertThrows(BusinessException.class, () -> service.act(anomaly.getId(), admin, link())).getErrorCode());
        when(projections.existsByDuplicateOf(transferId)).thenReturn(false);

        dup.setAppliedAmount(BigDecimal.TEN); // duplicate side already applied money
        assertEquals(ErrorCode.PAYMENT_CASE_INVALID_STATE, assertThrows(BusinessException.class, () -> service.act(anomaly.getId(), admin, link())).getErrorCode());
        dup.setAppliedAmount(BigDecimal.ZERO);

        when(refunds.findByAnomalyId(anomaly.getId())).thenReturn(Optional.of(new PaymentRefund())); // refund already exists
        assertEquals(ErrorCode.PAYMENT_CASE_INVALID_STATE, assertThrows(BusinessException.class, () -> service.act(anomaly.getId(), admin, link())).getErrorCode());
        when(refunds.findByAnomalyId(anomaly.getId())).thenReturn(Optional.empty());

        CaseActionCommand self = new CaseActionCommand(UUID.randomUUID(), 3, CaseAction.LINK_DUPLICATE, "x", null, transferId);
        assertEquals(ErrorCode.VALIDATION_ERROR, assertThrows(BusinessException.class, () -> service.act(anomaly.getId(), admin, self)).getErrorCode());
        assertNotEquals(PaymentTransferReconciliation.DUPLICATE, dup.getDisposition());
    }
}
