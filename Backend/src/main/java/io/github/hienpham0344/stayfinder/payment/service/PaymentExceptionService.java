package io.github.hienpham0344.stayfinder.payment.service;

import io.github.hienpham0344.stayfinder.booking.service.ChangeRefundCompleted;
import io.github.hienpham0344.stayfinder.common.enums.PaymentStatus;
import org.springframework.context.ApplicationEventPublisher;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.common.validation.Paging;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentCaseCommands.*;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentCaseViews.*;
import io.github.hienpham0344.stayfinder.payment.entity.*;
import io.github.hienpham0344.stayfinder.payment.repository.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.*;

/** Admin-facing paginated queries and audited, optimistic-concurrency case actions. */
@Service
public class PaymentExceptionService {
    private final PaymentAnomalyRepository anomalies;
    private final PaymentIncomingTransferRepository transfers;
    private final PaymentTransferReconciliationRepository projections;
    private final PaymentRefundRepository refunds;
    private final PaymentCaseEventRepository events;
    private final PaymentRepository payments;
    private final Clock clock;

    @Autowired
    private ApplicationEventPublisher publisher;

    public PaymentExceptionService(PaymentAnomalyRepository anomalies, PaymentIncomingTransferRepository transfers,
                                   PaymentTransferReconciliationRepository projections, PaymentRefundRepository refunds,
                                   PaymentCaseEventRepository events, Clock clock) {
        this(anomalies, transfers, projections, refunds, events, null, clock);
    }

    @Autowired
    public PaymentExceptionService(PaymentAnomalyRepository anomalies, PaymentIncomingTransferRepository transfers,
                                   PaymentTransferReconciliationRepository projections, PaymentRefundRepository refunds,
                                   PaymentCaseEventRepository events, PaymentRepository payments, Clock clock) {
        this.anomalies = anomalies; this.transfers = transfers; this.projections = projections;
        this.refunds = refunds; this.events = events; this.payments = payments; this.clock = clock;
    }

    // ---- queries ----
    @Transactional(readOnly = true)
    public Page<CaseView> cases(String status, String reason, UUID bookingId, int page, int size) {
        return anomalies.searchCases(blankToNull(status), blankToNull(reason), bookingId, Paging.newest(page, size)).map(this::view);
    }

    @Transactional(readOnly = true)
    public CaseDetail caseDetail(UUID anomalyId) {
        PaymentAnomaly a = anomalies.findById(anomalyId).orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        TransferView transfer = a.getTransferId() == null ? null : transferView(a.getTransferId());
        RefundView refund = refunds.findByAnomalyId(a.getId()).map(this::view).orElse(null);
        List<PaymentCaseEvent> caseEvents = events.findTop200ByAnomalyIdOrderByCreatedAtDescIdDesc(a.getId());
        return new CaseDetail(view(a), transfer, refund, caseEvents.stream().map(this::view).toList());
    }

    @Transactional(readOnly = true)
    public Page<TransferView> transfers(String disposition, String paymentCode, int page, int size) {
        PageRequest p = Paging.of(page, size);
        return transfers.search(blankToNull(disposition), blankToNull(paymentCode), PageRequest.of(p.getPageNumber(), p.getPageSize()))
                .map(row -> view((PaymentIncomingTransfer) row[0], (PaymentTransferReconciliation) row[1]));
    }

    @Transactional(readOnly = true)
    public Page<RefundView> refunds(String status, int page, int size) {
        return refunds.search(blankToNull(status), Paging.newest(page, size)).map(this::view);
    }

    // ---- commands ----
    @Transactional
    public CaseView act(UUID anomalyId, UUID actorId, CaseActionCommand cmd) {
        try {
            return doAct(anomalyId, actorId, cmd);
        } catch (OptimisticLockingFailureException e) {
            throw new BusinessException(ErrorCode.CONCURRENT_UPDATE);
        }
    }

    @Transactional
    public RefundView createRefund(UUID anomalyId, UUID actorId, CreateRefundCommand cmd) {
        try {
            String hash = hash("CREATE_REFUND", anomalyId, actorId, cmd.expectedVersion(), cmd.note(), cmd.evidenceReference());
            validateCommand(actorId, cmd.requestId(), cmd.note());
            PaymentAnomaly a = anomalies.findForUpdate(anomalyId)
                    .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
            PaymentCaseEvent replay = replay(cmd.requestId(), hash);
            if (replay != null) return refunds.findById(replay.getRefundId()).map(this::view).orElseThrow();
            requireExpectedVersion(a, cmd.expectedVersion());
            if (!PaymentAnomaly.OPEN.equals(a.getCaseStatus()) || a.getRefundDueAmount() == null
                    || a.getRefundDueAmount().signum() <= 0
                    || hasIdentityConflict(a)
                    || refunds.findByAnomalyId(a.getId()).isPresent()) {
                throw new BusinessException(ErrorCode.PAYMENT_CASE_INVALID_STATE);
            }
            Instant now = clock.instant();
            a.setCaseStatus(PaymentAnomaly.REFUND_PENDING);
            anomalies.saveAndFlush(a);
            PaymentRefund r = new PaymentRefund();
            r.setAnomalyId(a.getId()); r.setAmount(a.getRefundDueAmount()); r.setStatus(PaymentRefund.REQUESTED);
            r.setRequestedBy(actorId); r.setCreatedAt(now); r.setUpdatedAt(now);
            r = refunds.saveAndFlush(r);
            event(a, r.getId(), actorId, "REFUND_REQUESTED", null, r.getStatus(), cmd.note(), cmd.evidenceReference(),
                    null, a.getPaymentId(), cmd.requestId(), hash);
            return view(r);
        } catch (OptimisticLockingFailureException e) {
            throw new BusinessException(ErrorCode.CONCURRENT_UPDATE);
        }
    }

    @Transactional
    public RefundView approveRefund(UUID refundId, UUID actorId, CreateRefundCommand cmd) {
        return advanceRefund(refundId, actorId, cmd, null, RefundStep.APPROVE);
    }

    @Transactional
    public RefundView recordRefundTransfer(UUID refundId, UUID actorId, CompleteRefundCommand cmd) {
        return advanceRefund(refundId, actorId, refundNote(cmd), reference(cmd), RefundStep.RECORD);
    }

    @Transactional
    public RefundView completeRefund(UUID refundId, UUID actorId, CompleteRefundCommand cmd) {
        return advanceRefund(refundId, actorId, refundNote(cmd), reference(cmd), RefundStep.COMPLETE);
    }

    private enum RefundStep {
        APPROVE(PaymentRefund.REQUESTED, PaymentRefund.APPROVED, "REFUND_APPROVED"),
        RECORD(PaymentRefund.APPROVED, PaymentRefund.TRANSFER_RECORDED, "REFUND_TRANSFER_RECORDED"),
        COMPLETE(PaymentRefund.TRANSFER_RECORDED, PaymentRefund.SUCCEEDED, "REFUND_COMPLETED");

        final String from, to, action;

        RefundStep(String from, String to, String action) {
            this.from = from;
            this.to = to;
            this.action = action;
        }
    }

    private static CreateRefundCommand refundNote(CompleteRefundCommand cmd) {
        return new CreateRefundCommand(cmd.requestId(), cmd.expectedVersion(), cmd.note(), cmd.evidenceReference());
    }

    private static String reference(CompleteRefundCommand cmd) {
        String reference = blankToNull(cmd.refundReference());
        if (reference == null || reference.length() > 128) throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        return reference;
    }

    private RefundView advanceRefund(UUID refundId, UUID actorId, CreateRefundCommand cmd,
                                     String reference, RefundStep step) {
        validateCommand(actorId, cmd.requestId(), cmd.note());
        String hash = hash(step == RefundStep.COMPLETE ? "COMPLETE_REFUND" : step.action, refundId, actorId, cmd.expectedVersion(), reference, cmd.note(), cmd.evidenceReference());
        try {
            PaymentRefund r = refunds.findForUpdate(refundId)
                    .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
            if (replay(cmd.requestId(), hash) != null) return view(r);
            if (r.getVersion() != cmd.expectedVersion()) throw new BusinessException(ErrorCode.CONCURRENT_UPDATE);
            PaymentAnomaly a = anomalies.findForUpdate(r.getAnomalyId()).orElseThrow();
            if (!step.from.equals(r.getStatus()) || !PaymentAnomaly.REFUND_PENDING.equals(a.getCaseStatus())
                    || hasIdentityConflict(a)) {
                throw new BusinessException(ErrorCode.PAYMENT_CASE_INVALID_STATE);
            }
            Instant now = clock.instant();
            if (step == RefundStep.RECORD) {
                if (refunds.existsByRefundReference(reference)) throw new BusinessException(ErrorCode.RESOURCE_CONFLICT);
                r.setRefundReference(reference);
            } else if (step == RefundStep.COMPLETE) {
                if (!reference.equals(r.getRefundReference())) throw new BusinessException(ErrorCode.RESOURCE_CONFLICT);
                r.setSettledAt(now);
                a.setCaseStatus(PaymentAnomaly.REFUNDED);
                anomalies.save(a);
            }
            r.setStatus(step.to);
            r.setUpdatedAt(now);
            r = refunds.saveAndFlush(r);
            event(a, refundId, actorId, step.action, step.from, step.to, cmd.note(),
                    cmd.evidenceReference(), null, a.getPaymentId(), cmd.requestId(), hash);
            if (step == RefundStep.COMPLETE) {
                // Change listeners take room and booking locks before we lock the payment.
                if (publisher != null) publisher.publishEvent(new ChangeRefundCompleted(a.getBookingId(), a.getId()));
                markPaymentRefundedIfComplete(a);
            }
            return view(r);
        } catch (OptimisticLockingFailureException e) {
            throw new BusinessException(ErrorCode.CONCURRENT_UPDATE);
        }
    }

    private void markPaymentRefundedIfComplete(PaymentAnomaly a) {
        // Returning an unapplied transfer does not reverse the booking's successful payment.
        if (payments == null || a.getPaymentId() == null
                || !(PaymentCaseReason.BOOKING_CANCELLED_REFUND.equals(a.getCaseReason())
                || "BOOKING_STAY_REFUND".equals(a.getCaseReason()))) return;
        payments.findForUpdate(a.getPaymentId()).ifPresent(payment -> {
            BigDecimal totalRefunded = refunds.sumSettledBookingRefunds(a.getPaymentId());
            if (payment.getAmount() != null && totalRefunded != null
                    && totalRefunded.compareTo(payment.getAmount()) >= 0
                    && payment.getStatus() == PaymentStatus.SUCCESS) {
                payment.setStatus(PaymentStatus.REFUNDED);
                payments.saveAndFlush(payment);
            }
        });
    }

    private boolean hasIdentityConflict(PaymentAnomaly a) {
        if (PaymentCaseReason.IDENTITY_CONFLICT.equals(a.getCaseReason())) return true;
        if (a.getTransferId() == null) return false;
        return projections.findById(a.getTransferId())
                .map(PaymentTransferReconciliation::isIdentityConflict).orElse(false);
    }

    private CaseView doAct(UUID anomalyId, UUID actorId, CaseActionCommand cmd) {
        if (cmd.action() == null) throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        validateCommand(actorId, cmd.requestId(), cmd.note());
        String hash = hash(cmd.action().name(), anomalyId, actorId, cmd.expectedVersion(), cmd.note(),
                cmd.evidenceReference(), cmd.relatedTransferId());
        PaymentAnomaly a;
        if (cmd.action() == CaseAction.LINK_DUPLICATE) {
            UUID own = anomalies.findById(anomalyId).orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND))
                    .getTransferId();
            UUID original = cmd.relatedTransferId();
            if (own == null || original == null || own.equals(original)) throw new BusinessException(ErrorCode.VALIDATION_ERROR);
            // canonical order: projections by ascending UUID, then the case row
            List<PaymentTransferReconciliation> locked = projections.lockAllOrdered(List.of(own, original));
            if (locked.size() != 2) throw new BusinessException(ErrorCode.RESOURCE_NOT_FOUND);
            a = anomalies.findForUpdate(anomalyId).orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
            PaymentCaseEvent replay = replay(cmd.requestId(), hash);
            if (replay != null) return view(a);
            requireExpectedVersion(a, cmd.expectedVersion());
            requireOpen(a);
            PaymentTransferReconciliation dup = locked.stream().filter(p -> p.getTransferId().equals(own)).findFirst().orElseThrow();
            PaymentTransferReconciliation orig = locked.stream().filter(p -> p.getTransferId().equals(original)).findFirst().orElseThrow();
            PaymentIncomingTransfer dt = transfers.findById(own).orElseThrow();
            PaymentIncomingTransfer ot = transfers.findById(original).orElseThrow();
            if (!dt.getProvider().equals(ot.getProvider()) || !dt.getProviderScope().equals(ot.getProviderScope())) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR);
            }
            if (!PaymentTransferReconciliation.EXCEPTION.equals(dup.getDisposition())
                    || dup.getAppliedAmount().signum() != 0 || dup.getDuplicateOf() != null
                    || projections.existsByDuplicateOf(own)                       // duplicate side must not be an original (no chains)
                    || PaymentTransferReconciliation.DUPLICATE.equals(orig.getDisposition()) // original must not itself be a duplicate
                    || orig.getDuplicateOf() != null
                    || refunds.findByAnomalyId(a.getId()).isPresent()) {            // nothing refunded/refundable-in-flight on duplicate
                throw new BusinessException(ErrorCode.PAYMENT_CASE_INVALID_STATE);
            }
            Instant now = clock.instant();
            dup.setDisposition(PaymentTransferReconciliation.DUPLICATE);
            dup.setDuplicateOf(original);
            dup.setUpdatedAt(now);
            projections.saveAndFlush(dup);
            return finish(a, actorId, cmd, hash, PaymentAnomaly.RESOLVED_MANUAL, "LINK_DUPLICATE", original);
        }
        a = anomalies.findForUpdate(anomalyId).orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        PaymentCaseEvent replay = replay(cmd.requestId(), hash);
        if (replay != null) return view(a);
        requireExpectedVersion(a, cmd.expectedVersion());
        requireOpen(a);
        return switch (cmd.action()) {
            case DISMISS -> {
                if (a.getRefundDueAmount() != null && a.getRefundDueAmount().signum() > 0) {
                    boolean alreadyRefunded = refunds.findByAnomalyId(a.getId())
                            .filter(r -> PaymentRefund.SUCCEEDED.equals(r.getStatus())
                                    && r.getAmount() != null && r.getAmount().compareTo(a.getRefundDueAmount()) >= 0)
                            .isPresent();
                    if (!alreadyRefunded) {
                        throw new BusinessException(ErrorCode.PAYMENT_CASE_INVALID_STATE,
                                "Cannot dismiss a case with an unresolved refund obligation");
                    }
                }
                yield finish(a, actorId, cmd, hash, PaymentAnomaly.DISMISSED, "DISMISS", null);
            }
            case RESOLVE_MANUAL -> {
                if (cmd.evidenceReference() == null || cmd.evidenceReference().isBlank()) {
                    throw new BusinessException(ErrorCode.VALIDATION_ERROR);
                }
                yield finish(a, actorId, cmd, hash, PaymentAnomaly.RESOLVED_MANUAL, "RESOLVE_MANUAL", null);
            }
            default -> throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        };
    }

    private CaseView finish(PaymentAnomaly a, UUID actorId, CaseActionCommand cmd, String hash, String newStatus,
                            String action, UUID related) {
        String previous = a.getCaseStatus();
        a.setCaseStatus(newStatus);
        a = anomalies.saveAndFlush(a);
        event(a, null, actorId, action, previous, newStatus, cmd.note(), cmd.evidenceReference(), related, null,
                cmd.requestId(), hash);
        return view(a);
    }

    private void requireOpen(PaymentAnomaly a) {
        if (a.getCaseReason() == null || !PaymentAnomaly.OPEN.equals(a.getCaseStatus())) {
            throw new BusinessException(ErrorCode.PAYMENT_CASE_INVALID_STATE);
        }
    }

    private void requireExpectedVersion(PaymentAnomaly a, long expectedVersion) {
        if (a.getVersion() == null || a.getVersion() != expectedVersion) {
            throw new BusinessException(ErrorCode.CONCURRENT_UPDATE);
        }
    }

    private void validateCommand(UUID actorId, UUID requestId, String note) {
        if (actorId == null || requestId == null || note == null || note.isBlank() || note.length() > 1000) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
    }

    private PaymentCaseEvent replay(UUID requestId, String hash) {
        PaymentCaseEvent existing = events.findByRequestId(requestId).orElse(null);
        if (existing == null) return null;
        if (!hash.equals(existing.getRequestHash())) throw new BusinessException(ErrorCode.RESOURCE_CONFLICT);
        return existing;
    }

    private PaymentCaseEvent event(PaymentAnomaly a, UUID refundId, UUID actorId, String action, String previous, String next,
                                   String note, String evidence, UUID related, UUID paymentId, UUID requestId, String hash) {
        PaymentCaseEvent e = new PaymentCaseEvent();
        e.setTransferId(a.getTransferId()); e.setAnomalyId(a.getId()); e.setRefundId(refundId); e.setActorId(actorId);
        e.setAction(action); e.setPreviousStatus(previous); e.setNewStatus(next); e.setResolutionNote(note.trim());
        e.setEvidenceReference(evidence); e.setRelatedTransferId(related); e.setPaymentId(paymentId);
        e.setRequestId(requestId); e.setRequestHash(hash); e.setCreatedAt(clock.instant());
        if (refundId != null && (PaymentRefund.TRANSFER_RECORDED.equals(next) || PaymentRefund.SUCCEEDED.equals(next))) {
            e.setRefundReference(refunds.findById(refundId).map(PaymentRefund::getRefundReference).orElse(null));
        }
        return events.save(e);
    }

    private static String hash(Object... parts) {
        StringBuilder sb = new StringBuilder();
        for (Object p : parts) sb.append(p == null ? "" : p).append('\u001f');
        return SepayWebhookProcessor.sha256(sb.toString());
    }

    private static String blankToNull(String s) { return s == null || s.isBlank() ? null : s.trim(); }

    private CaseView view(PaymentAnomaly a) {
        String reason = a.getCaseReason() != null ? a.getCaseReason() : a.getReason();
        return new CaseView(a.getId(), a.getTransferId(), a.getPaymentId(), a.getBookingId(), a.getTransactionId(),
                reason, a.getCaseStatus(), a.getAmount(), a.getRefundDueAmount(),
                a.getVersion() == null ? 0 : a.getVersion(), a.getCreatedAt());
    }

    private TransferView transferView(UUID id) {
        return view(transfers.findById(id).orElseThrow(), projections.findById(id).orElse(null));
    }

    private TransferView view(PaymentIncomingTransfer t, PaymentTransferReconciliation r) {
        if (r == null) {
            return new TransferView(t.getId(), t.getProvider(), t.getProviderScope(), t.getProviderTxId(), t.getPaymentCode(),
                    t.getReferenceCode(), t.getAmount(), t.getOccurredAt(), t.getSource(), t.getCreatedAt(), "OBSERVED_ONLY",
                    false, null, BigDecimal.ZERO, null, 0);
        }
        return new TransferView(t.getId(), t.getProvider(), t.getProviderScope(), t.getProviderTxId(), t.getPaymentCode(),
                t.getReferenceCode(), t.getAmount(), t.getOccurredAt(), t.getSource(), t.getCreatedAt(), r.getDisposition(),
                r.isIdentityConflict(), r.getMatchedPaymentId(), r.getAppliedAmount(), r.getDuplicateOf(), r.getAttemptCount());
    }

    private RefundView view(PaymentRefund r) {
        return new RefundView(r.getId(), r.getAnomalyId(), r.getAmount(), r.getStatus(), r.getRequestedBy(),
                r.getRefundReference(), r.getSettledAt(), r.getVersion() == null ? 0 : r.getVersion(), r.getCreatedAt(), r.getUpdatedAt());
    }

    private EventView view(PaymentCaseEvent e) {
        return new EventView(e.getId(), e.getTransferId(), e.getAnomalyId(), e.getRefundId(), e.getActorId(), e.getAction(),
                e.getPreviousStatus(), e.getNewStatus(), e.getResolutionNote(), e.getEvidenceReference(),
                e.getRelatedTransferId(), e.getPaymentId(), e.getRefundReference(), e.getCreatedAt());
    }
}
