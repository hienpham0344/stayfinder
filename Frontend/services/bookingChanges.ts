import { apiRequest, ApiPayment } from './api';

export type ChangeSelection = { detailId: string; roomId: string; checkIn: string; checkOut: string };
export type ChangeResult = ChangeSelection & {
  status: 'QUOTE' | 'PENDING' | 'REFUND_PENDING' | 'APPLIED';
  snapshotId: string;
  roomName: string;
  subtotal: number;
  delta: number;
  expiresAt: string | null;
  payment: ApiPayment | null;
};
export const bookingChanges = (id: string, token: string) => {
  const path = '/api/bookings/' + encodeURIComponent(id) + '/changes';
  return {
    current: () => apiRequest<ChangeResult | null>(path, { token }),
    quote: (body: ChangeSelection) =>
      apiRequest<ChangeResult>(path + '/quote', { token, method: 'POST', body }),
    submit: (selection: ChangeSelection, quote: ChangeResult) =>
      apiRequest<ChangeResult>(path, {
        token,
        method: 'POST',
        body: { ...selection, expectedDelta: quote.delta, expectedSnapshotId: quote.snapshotId },
      }),
  };
};
