import { apiRequest } from './api';

export type SettlementRole = 'admin' | 'partner';
export type Settlement = {
  partnerId: string;
  partnerName: string | null;
  month: string;
  detailCount: number;
  gross: number;
  refunds: number;
  commissionPercent: number;
  commission: number;
  payout: number;
  status: 'OPEN' | 'REFUND_PENDING' | 'READY' | 'ZERO' | 'PAID';
  transferReference?: string;
  proofUrl?: string;
  recordedAt?: string;
};

export function settlements(token: string, role: SettlementRole, month: string) {
  return apiRequest<Settlement[]>(`/api/${role}/settlements?month=${encodeURIComponent(month)}`, { token });
}

export function recordPayout(token: string, row: Settlement, reference: string, proof: string) {
  return apiRequest<Settlement>(`/api/admin/settlements/${row.partnerId}/payout?month=${row.month}`, {
    method: 'POST', token,
    body: { expectedPayout: row.payout, transferReference: reference.trim(), proofUrl: proof.trim() },
  });
}
