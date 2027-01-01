import { apiEnabled, apiRequest, listQuery, type ApiPage } from './api.ts';

export type PaymentCaseAction = 'DISMISS' | 'RESOLVE_MANUAL' | 'LINK_DUPLICATE';

export type PaymentAnomalyCaseView = {
  id: string;
  transferId: string | null;
  paymentId: string | null;
  bookingId: string | null;
  transactionId: string | null;
  caseReason: string;
  caseStatus: string;
  amount: number;
  refundDueAmount: number;
  version: number;
  createdAt: string;
};

export type PaymentTransferView = {
  id: string;
  provider: string;
  providerScope: string;
  providerTxId: string;
  paymentCode: string | null;
  referenceCode: string | null;
  amount: number;
  occurredAt: string | null;
  source: string;
  createdAt: string;
  disposition: string | null;
  identityConflict: boolean;
  matchedPaymentId: string | null;
  appliedAmount: number | null;
  duplicateOf: string | null;
  attemptCount: number;
};

export type PaymentRefundView = {
  id: string;
  anomalyId: string;
  amount: number;
  status: string;
  requestedBy: string | null;
  refundReference: string | null;
  settledAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string | null;
};

export type PaymentCaseEventView = {
  id: string;
  transferId: string | null;
  anomalyId: string | null;
  refundId: string | null;
  actorId: string | null;
  action: string;
  previousStatus: string | null;
  newStatus: string | null;
  resolutionNote: string | null;
  evidenceReference: string | null;
  relatedTransferId: string | null;
  paymentId: string | null;
  refundReference: string | null;
  createdAt: string;
};

export type PaymentAnomalyCaseDetail = {
  caseView: PaymentAnomalyCaseView;
  transfer: PaymentTransferView | null;
  refund: PaymentRefundView | null;
  events: PaymentCaseEventView[];
};

export type ReconciliationRunView = {
  id: string;
  providerScope: string;
  status: string;
  windowFrom: string | null;
  windowTo: string | null;
  advancesWatermark: boolean;
  runFence: number | null;
  seenCount: number;
  lastErrorCode: string | null;
  createdAt: string;
  finishedAt: string | null;
};

export type ReconciliationStateView = {
  providerScope: string;
  mode: string;
  enabled: boolean;
  watermarkAt: string | null;
  leaseUntil: string | null;
  fence: number;
  failureCount: number;
  nextAttemptAt: string | null;
};

export type QuarantinedBookingJob = {
  bookingId: string;
  userId: string;
  status: string;
  retryCount: number;
  lastError: string | null;
  quarantinedAt: string;
  nextRetryAt: string | null;
};

export type QuarantinedRewardJob = {
  bookingId: string;
  userId: string;
  paidAmount: number;
  retryCount: number;
  lastError: string | null;
  quarantinedAt: string;
  createdAt: string;
};

export type JobRequeueResult = { bookingId: string; requeued: boolean };

export type AdminAuditLog = {
  id: string;
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  reason: string | null;
  createdAt: string;
};

export type CaseActionCommand = {
  requestId: string;
  expectedVersion: number;
  action: PaymentCaseAction;
  note: string;
  evidenceReference?: string | null;
  relatedTransferId?: string | null;
};

export type CreateRefundCommand = {
  requestId: string;
  expectedVersion: number;
  note: string;
  evidenceReference?: string | null;
};

export type CompleteRefundCommand = {
  requestId: string;
  expectedVersion: number;
  refundReference: string;
  note: string;
  evidenceReference?: string | null;
};

export type ReconciliationRunRequest = {
  from: string | null;
  to: string | null;
  advancesWatermark: boolean;
};

export type DemoAdminOpsAdapter = {
  paymentAnomalies: (page?: number, status?: string, reason?: string, bookingId?: string) => Promise<ApiPage<PaymentAnomalyCaseView>>;
  paymentAnomalyDetail: (id: string) => Promise<PaymentAnomalyCaseDetail>;
  paymentAnomalyAction: (id: string, command: CaseActionCommand) => Promise<PaymentAnomalyCaseView>;
  createRefund: (anomalyId: string, command: CreateRefundCommand) => Promise<PaymentRefundView>;
  paymentRefunds: (page?: number, status?: string) => Promise<ApiPage<PaymentRefundView>>;
  approveRefund: (refundId: string, command: CreateRefundCommand) => Promise<PaymentRefundView>;
  recordRefundTransfer: (refundId: string, command: CompleteRefundCommand) => Promise<PaymentRefundView>;
  completeRefund: (refundId: string, command: CompleteRefundCommand) => Promise<PaymentRefundView>;
  paymentTransfers: (page?: number, disposition?: string, paymentCode?: string) => Promise<ApiPage<PaymentTransferView>>;
  reconciliationState: () => Promise<ReconciliationStateView>;
  reconciliationRuns: (page?: number) => Promise<ApiPage<ReconciliationRunView>>;
  requestReconciliationRun: (request: ReconciliationRunRequest) => Promise<ReconciliationRunView>;
  quarantinedBookings: (page?: number) => Promise<ApiPage<QuarantinedBookingJob>>;
  requeueBooking: (bookingId: string) => Promise<JobRequeueResult>;
  quarantinedRewards: (page?: number) => Promise<ApiPage<QuarantinedRewardJob>>;
  requeueReward: (bookingId: string) => Promise<JobRequeueResult>;
  auditLogs: (page?: number) => Promise<ApiPage<AdminAuditLog>>;
};

let demoOpsAdapter: DemoAdminOpsAdapter | null = null;
export function registerDemoAdminOpsApi(adapter: DemoAdminOpsAdapter) {
  demoOpsAdapter = adapter;
}

export function createAdminRequestId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const hex = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 36; i += 1) {
    if (i === 8 || i === 13 || i === 18 || i === 23) out += '-';
    else if (i === 14) out += '4';
    else if (i === 19) out += hex[(Math.floor(Math.random() * 4) + 8)];
    else out += hex[Math.floor(Math.random() * 16)];
  }
  return out;
}

export const adminOpsApi = {
  paymentAnomalies: (token: string, page = 0, filters: { status?: string; reason?: string; bookingId?: string } = {}) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.paymentAnomalies(page, filters.status, filters.reason, filters.bookingId)
      : apiRequest<ApiPage<PaymentAnomalyCaseView>>(`/api/admin/payment-anomalies?${listQuery({ page, ...filters })}`, { token }),
  paymentAnomalyDetail: (id: string, token: string) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.paymentAnomalyDetail(id)
      : apiRequest<PaymentAnomalyCaseDetail>(`/api/admin/payment-anomalies/${encodeURIComponent(id)}`, { token }),
  paymentAnomalyAction: (id: string, command: CaseActionCommand, token: string) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.paymentAnomalyAction(id, command)
      : apiRequest<PaymentAnomalyCaseView>(`/api/admin/payment-anomalies/${encodeURIComponent(id)}/actions`, { method: 'POST', token, body: command }),
  createRefund: (anomalyId: string, command: CreateRefundCommand, token: string) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.createRefund(anomalyId, command)
      : apiRequest<PaymentRefundView>(`/api/admin/payment-anomalies/${encodeURIComponent(anomalyId)}/refunds`, { method: 'POST', token, body: command }),
  paymentRefunds: (token: string, page = 0, status?: string) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.paymentRefunds(page, status)
      : apiRequest<ApiPage<PaymentRefundView>>(`/api/admin/payment-refunds?${listQuery({ page, status })}`, { token }),
  approveRefund: (refundId: string, command: CreateRefundCommand, token: string) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.approveRefund(refundId, command)
      : apiRequest<PaymentRefundView>(`/api/admin/payment-refunds/${encodeURIComponent(refundId)}/approve`, { method: 'POST', token, body: command }),
  recordRefundTransfer: (refundId: string, command: CompleteRefundCommand, token: string) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.recordRefundTransfer(refundId, command)
      : apiRequest<PaymentRefundView>(`/api/admin/payment-refunds/${encodeURIComponent(refundId)}/record-transfer`, { method: 'POST', token, body: command }),
  completeRefund: (refundId: string, command: CompleteRefundCommand, token: string) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.completeRefund(refundId, command)
      : apiRequest<PaymentRefundView>(`/api/admin/payment-refunds/${encodeURIComponent(refundId)}/complete`, { method: 'POST', token, body: command }),
  paymentTransfers: (token: string, page = 0, filters: { disposition?: string; paymentCode?: string } = {}) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.paymentTransfers(page, filters.disposition, filters.paymentCode)
      : apiRequest<ApiPage<PaymentTransferView>>(`/api/admin/payment-transfers?${listQuery({ page, ...filters })}`, { token }),
  reconciliationState: (token: string) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.reconciliationState()
      : apiRequest<ReconciliationStateView>('/api/admin/payment-reconciliation/state', { token }),
  reconciliationRuns: (token: string, page = 0) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.reconciliationRuns(page)
      : apiRequest<ApiPage<ReconciliationRunView>>(`/api/admin/payment-reconciliation/runs?${listQuery({ page })}`, { token }),
  requestReconciliationRun: (request: ReconciliationRunRequest, token: string) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.requestReconciliationRun(request)
      : apiRequest<ReconciliationRunView>('/api/admin/payment-reconciliation/runs', { method: 'POST', token, body: request }),
  quarantinedBookings: (token: string, page = 0) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.quarantinedBookings(page)
      : apiRequest<ApiPage<QuarantinedBookingJob>>(`/api/admin/jobs/bookings/quarantined?${listQuery({ page })}`, { token }),
  requeueBooking: (bookingId: string, token: string) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.requeueBooking(bookingId)
      : apiRequest<JobRequeueResult>(`/api/admin/jobs/bookings/${encodeURIComponent(bookingId)}/requeue`, { method: 'POST', token }),
  quarantinedRewards: (token: string, page = 0) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.quarantinedRewards(page)
      : apiRequest<ApiPage<QuarantinedRewardJob>>(`/api/admin/jobs/rewards-outbox/quarantined?${listQuery({ page })}`, { token }),
  requeueReward: (bookingId: string, token: string) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.requeueReward(bookingId)
      : apiRequest<JobRequeueResult>(`/api/admin/jobs/rewards-outbox/${encodeURIComponent(bookingId)}/requeue`, { method: 'POST', token }),
  auditLogs: (token: string, page = 0) =>
    !apiEnabled && demoOpsAdapter
      ? demoOpsAdapter.auditLogs(page)
      : apiRequest<ApiPage<AdminAuditLog>>(`/api/admin/audit-logs?${listQuery({ page })}`, { token }),
};
