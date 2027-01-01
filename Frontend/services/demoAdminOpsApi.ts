import type { ApiPage } from './api.ts';
import {
  registerDemoAdminOpsApi,
  type AdminAuditLog,
  type CaseActionCommand,
  type CompleteRefundCommand,
  type CreateRefundCommand,
  type DemoAdminOpsAdapter,
  type JobRequeueResult,
  type PaymentAnomalyCaseDetail,
  type PaymentAnomalyCaseView,
  type PaymentCaseEventView,
  type PaymentRefundView,
  type PaymentTransferView,
  type QuarantinedBookingJob,
  type QuarantinedRewardJob,
  type ReconciliationRunRequest,
  type ReconciliationRunView,
  type ReconciliationStateView,
} from './adminOpsApi.ts';

const PAGE_SIZE = 20;
function paginate<T>(items: T[], page = 0): ApiPage<T> {
  const safePage = Math.max(0, page);
  const start = safePage * PAGE_SIZE;
  return {
    content: items.slice(start, start + PAGE_SIZE).map((item) => ({ ...item })),
    totalPages: items.length === 0 ? 0 : Math.ceil(items.length / PAGE_SIZE),
    number: safePage,
    totalElements: items.length,
    size: PAGE_SIZE,
    first: safePage === 0,
    last: items.length === 0 || (safePage + 1) * PAGE_SIZE >= items.length,
  };
}

const anomalies: PaymentAnomalyCaseView[] = [
  {
    id: 'anom-1001',
    transferId: 'tr-1001',
    paymentId: 'pay-1002',
    bookingId: 'bk-1002',
    transactionId: 'TXN-20261126-1002',
    caseReason: 'BOOKING_CANCELLED_REFUND',
    caseStatus: 'OPEN',
    amount: 8_200_000,
    refundDueAmount: 8_200_000,
    version: 1,
    createdAt: '2026-11-29T09:15:00Z',
  },
  {
    id: 'anom-1002',
    transferId: 'tr-1002',
    paymentId: null,
    bookingId: null,
    transactionId: 'TXN-20261129-9901',
    caseReason: 'UNMATCHED',
    caseStatus: 'OPEN',
    amount: 1_200_000,
    refundDueAmount: 0,
    version: 1,
    createdAt: '2026-11-29T10:30:00Z',
  },
];

const transfers: PaymentTransferView[] = [
  {
    id: 'tr-1001',
    provider: 'SEPAY',
    providerScope: 'SANDBOX',
    providerTxId: 'SEPAY-TX-8801',
    paymentCode: 'SF1002DEMO',
    referenceCode: 'FT263310091',
    amount: 8_200_000,
    occurredAt: '2026-11-26T10:11:55Z',
    source: 'WEBHOOK_NATIVE',
    createdAt: '2026-11-26T10:12:00Z',
    disposition: 'APPLIED',
    identityConflict: false,
    matchedPaymentId: 'pay-1002',
    appliedAmount: 8_200_000,
    duplicateOf: null,
    attemptCount: 1,
  },
  {
    id: 'tr-1002',
    provider: 'SEPAY',
    providerScope: 'SANDBOX',
    providerTxId: 'SEPAY-TX-8802',
    paymentCode: null,
    referenceCode: 'FT263340992',
    amount: 1_200_000,
    occurredAt: '2026-11-29T10:29:40Z',
    source: 'RECONCILIATION_POLL',
    createdAt: '2026-11-29T10:30:00Z',
    disposition: 'EXCEPTION',
    identityConflict: false,
    matchedPaymentId: null,
    appliedAmount: 0,
    duplicateOf: null,
    attemptCount: 1,
  },
];

const refunds: PaymentRefundView[] = [];

const events: PaymentCaseEventView[] = [
  {
    id: 'ev-1001',
    transferId: 'tr-1001',
    anomalyId: 'anom-1001',
    refundId: null,
    actorId: 'u-4',
    action: 'CASE_OPENED',
    previousStatus: null,
    newStatus: 'OPEN',
    resolutionNote: 'Khách hủy đơn đã thanh toán trước ngày nhận phòng.',
    evidenceReference: null,
    relatedTransferId: null,
    paymentId: 'pay-1002',
    refundReference: null,
    createdAt: '2026-11-29T09:15:00Z',
  },
];

let reconState: ReconciliationStateView = {
  providerScope: 'SEPAY_SANDBOX',
  mode: 'HYBRID_WEBHOOK_POLL',
  enabled: true,
  watermarkAt: '2026-11-29T11:00:00Z',
  leaseUntil: null,
  fence: 12,
  failureCount: 0,
  nextAttemptAt: '2026-11-29T11:05:00Z',
};

const reconRuns: ReconciliationRunView[] = [
  {
    id: 'run-1001',
    providerScope: 'SEPAY_SANDBOX',
    status: 'COMPLETED',
    windowFrom: '2026-11-29T10:00:00Z',
    windowTo: '2026-11-29T11:00:00Z',
    advancesWatermark: true,
    runFence: 12,
    seenCount: 2,
    lastErrorCode: null,
    createdAt: '2026-11-29T11:00:00Z',
    finishedAt: '2026-11-29T11:00:03Z',
  },
];

let quarantinedBookings: QuarantinedBookingJob[] = [
  {
    bookingId: 'bk-9001',
    userId: 'u-3',
    status: 'CONFIRMED',
    retryCount: 5,
    lastError: 'Transient lock timeout during post-checkout completion sweep',
    quarantinedAt: '2026-11-29T06:00:00Z',
    nextRetryAt: null,
  },
];

let quarantinedRewards: QuarantinedRewardJob[] = [
  {
    bookingId: 'bk-9002',
    userId: 'u-4',
    paidAmount: 2_500_000,
    retryCount: 4,
    lastError: 'Reward ledger optimistic version retry limit reached',
    quarantinedAt: '2026-11-29T07:30:00Z',
    createdAt: '2026-11-29T07:00:00Z',
  },
];

const auditLogs: AdminAuditLog[] = [
  {
    id: 'aud-1001',
    actorId: 'u-2',
    action: 'ACCOMMODATION_APPROVED',
    targetType: 'ACCOMMODATION',
    targetId: 'acc-1',
    reason: 'Đầy đủ hình ảnh thực tế và giấy phép lưu trú.',
    createdAt: '2026-11-28T09:00:00Z',
  },
];

const refundRequests = new Map<string, { payload: string; refund: PaymentRefundView }>();

function replayRefund(action: string, id: string, command: CreateRefundCommand) {
  if (!command.requestId || !command.note.trim() || command.note.length > 1000) throw new Error('Thiếu mã yêu cầu hoặc ghi chú.');
  const payload = JSON.stringify([action, id, command.expectedVersion, command.note, command.evidenceReference,
    'refundReference' in command ? command.refundReference : null]);
  const previous = refundRequests.get(command.requestId);
  if (previous && previous.payload !== payload) throw new Error('Mã yêu cầu đã được sử dụng.');
  return { payload, previous: previous?.refund };
}

function auditRefund(anomaly: PaymentAnomalyCaseView, refund: PaymentRefundView, action: string,
                     previousStatus: string | null, command: CreateRefundCommand, payload: string) {
  refundRequests.set(command.requestId, { payload, refund });
  events.unshift({
    id: command.requestId, transferId: anomaly.transferId, anomalyId: anomaly.id, refundId: refund.id,
    actorId: 'demo-admin-1', action, previousStatus, newStatus: refund.status, resolutionNote: command.note.trim(),
    evidenceReference: command.evidenceReference ?? null, relatedTransferId: null, paymentId: anomaly.paymentId,
    refundReference: refund.refundReference, createdAt: refund.updatedAt ?? refund.createdAt,
  });
  return { ...refund };
}

const refundSteps = {
  REFUND_APPROVED: ['REQUESTED', 'APPROVED'],
  REFUND_TRANSFER_RECORDED: ['APPROVED', 'TRANSFER_RECORDED'],
  REFUND_COMPLETED: ['TRANSFER_RECORDED', 'SUCCEEDED'],
} as const;

function advanceRefund(id: string, action: keyof typeof refundSteps, command: CreateRefundCommand & { refundReference?: string }) {
  const { payload, previous } = replayRefund(action, id, command);
  if (previous) return { ...previous };
  const refund = refunds.find((item) => item.id === id);
  const anomaly = anomalies.find((item) => item.id === refund?.anomalyId);
  const [from, to] = refundSteps[action];
  if (!refund || anomaly?.caseStatus !== 'REFUND_PENDING' || refund.status !== from || refund.version !== command.expectedVersion) {
    throw new Error('Trạng thái hoàn tiền không hợp lệ. Vui lòng tải lại.');
  }
  const now = new Date().toISOString();
  if (action === 'REFUND_TRANSFER_RECORDED') {
    const reference = command.refundReference?.trim();
    if (!reference || reference.length > 128 || refunds.some((item) => item.refundReference === reference)) {
      throw new Error('Mã giao dịch không hợp lệ hoặc đã được sử dụng.');
    }
    refund.refundReference = reference;
  } else if (action === 'REFUND_COMPLETED') {
    if (command.refundReference?.trim() !== refund.refundReference) throw new Error('Sai mã giao dịch.');
    refund.settledAt = now;
    anomaly.caseStatus = 'REFUNDED';
    anomaly.version += 1;
  }
  refund.status = to;
  refund.updatedAt = now;
  refund.version += 1;
  return auditRefund(anomaly, refund, action, from, command, payload);
}

const demoAdminOpsAdapter: DemoAdminOpsAdapter = {
  async paymentAnomalies(page = 0, status?: string, reason?: string, bookingId?: string) {
    const filtered = anomalies.filter((item) =>
      (!status || item.caseStatus === status)
      && (!reason || item.caseReason === reason)
      && (!bookingId || item.bookingId === bookingId));
    return paginate(filtered, page);
  },
  async paymentAnomalyDetail(id: string): Promise<PaymentAnomalyCaseDetail> {
    const found = anomalies.find((item) => item.id === id);
    if (!found) throw new Error('Không tìm thấy hồ sơ bất thường thanh toán.');
    return {
      caseView: { ...found },
      transfer: transfers.find((t) => t.id === found.transferId) ?? null,
      refund: refunds.find((r) => r.anomalyId === found.id) ?? null,
      events: events.filter((e) => e.anomalyId === found.id),
    };
  },
  async paymentAnomalyAction(id: string, command: CaseActionCommand) {
    const found = anomalies.find((item) => item.id === id);
    if (!found) throw new Error('Không tìm thấy hồ sơ bất thường.');
    if (found.caseStatus !== 'OPEN') throw new Error('Hồ sơ không còn mở.');
    if (command.action === 'DISMISS' && found.refundDueAmount > 0) {
      throw new Error('Không thể bỏ qua hồ sơ đang có số tiền cần hoàn trả.');
    }
    if (command.action === 'RESOLVE_MANUAL' && (!command.evidenceReference || !command.evidenceReference.trim())) {
      throw new Error('Cần nhập mã chứng từ đối chiếu khi xử lý thủ công.');
    }
    found.caseStatus = command.action === 'DISMISS' ? 'DISMISSED' : 'RESOLVED_MANUAL';
    found.version += 1;
    auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actorId: 'demo-admin-1',
      action: `PAYMENT_CASE_${command.action}`,
      targetType: 'PAYMENT_ANOMALY',
      targetId: id,
      reason: command.note,
      createdAt: new Date().toISOString(),
    });
    return { ...found };
  },
  async createRefund(anomalyId: string, command: CreateRefundCommand) {
    const found = anomalies.find((item) => item.id === anomalyId);
    if (!found) throw new Error('Không tìm thấy hồ sơ bất thường.');
    const existing = refunds.find((item) => item.anomalyId === anomalyId);
    const { payload, previous } = replayRefund('REFUND_REQUESTED', anomalyId, command);
    if (previous) return { ...previous };
    if (existing || found.caseStatus !== 'OPEN' || found.refundDueAmount <= 0 || found.version !== command.expectedVersion) {
      throw new Error('Không thể tạo yêu cầu hoàn tiền cho hồ sơ này.');
    }
    const created: PaymentRefundView = {
      id: `ref-${Date.now()}`,
      anomalyId,
      amount: found.refundDueAmount,
      status: 'REQUESTED',
      requestedBy: 'demo-admin-1',
      refundReference: null,
      settledAt: null,
      version: 0,
      createdAt: new Date().toISOString(),
      updatedAt: null,
    };
    refunds.unshift(created);
    found.caseStatus = 'REFUND_PENDING';
    found.version += 1;
    return auditRefund(found, created, 'REFUND_REQUESTED', null, command, payload);
  },
  async paymentRefunds(page = 0, status?: string) {
    const filtered = status ? refunds.filter((item) => item.status === status) : refunds;
    return paginate(filtered, page);
  },
  async approveRefund(id: string, command: CreateRefundCommand) {
    return advanceRefund(id, 'REFUND_APPROVED', command);
  },
  async recordRefundTransfer(id: string, command: CompleteRefundCommand) {
    return advanceRefund(id, 'REFUND_TRANSFER_RECORDED', command);
  },
  async completeRefund(id: string, command: CompleteRefundCommand) {
    return advanceRefund(id, 'REFUND_COMPLETED', command);
  },
  async paymentTransfers(page = 0, disposition?: string, paymentCode?: string) {
    const filtered = transfers.filter((item) =>
      (!disposition || item.disposition === disposition)
      && (!paymentCode || (item.paymentCode ?? '').toLowerCase().includes(paymentCode.toLowerCase())));
    return paginate(filtered, page);
  },
  async reconciliationState() {
    return { ...reconState };
  },
  async reconciliationRuns(page = 0) {
    return paginate(reconRuns, page);
  },
  async requestReconciliationRun(request: ReconciliationRunRequest) {
    const now = new Date().toISOString();
    reconState = { ...reconState, fence: reconState.fence + 1, watermarkAt: request.advancesWatermark ? now : reconState.watermarkAt };
    const created: ReconciliationRunView = {
      id: `run-${Date.now()}`,
      providerScope: 'SEPAY_SANDBOX',
      status: 'COMPLETED',
      windowFrom: request.from,
      windowTo: request.to ?? now,
      advancesWatermark: request.advancesWatermark,
      runFence: reconState.fence,
      seenCount: transfers.length,
      lastErrorCode: null,
      createdAt: now,
      finishedAt: now,
    };
    reconRuns.unshift(created);
    return { ...created };
  },
  async quarantinedBookings(page = 0) {
    return paginate(quarantinedBookings, page);
  },
  async requeueBooking(bookingId: string): Promise<JobRequeueResult> {
    quarantinedBookings = quarantinedBookings.filter((item) => item.bookingId !== bookingId);
    return { bookingId, requeued: true };
  },
  async quarantinedRewards(page = 0) {
    return paginate(quarantinedRewards, page);
  },
  async requeueReward(bookingId: string): Promise<JobRequeueResult> {
    quarantinedRewards = quarantinedRewards.filter((item) => item.bookingId !== bookingId);
    return { bookingId, requeued: true };
  },
  async auditLogs(page = 0) {
    return paginate(auditLogs, page);
  },
};

registerDemoAdminOpsApi(demoAdminOpsAdapter);
