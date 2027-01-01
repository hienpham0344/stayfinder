import { apiRequest } from './api.ts';

export type PartnerAction = 'IN' | 'OUT' | 'ABSENT' | 'INCIDENT';
export type StayLine = {
  detailId: string; name: string | null; quantity: number; checkIn: string; checkOut: string;
  status: 'EXPECTED' | 'IN' | 'OUT' | 'ABSENT' | 'CANCELLED'; amount: number;
  actions: (PartnerAction | 'CANCEL')[];
};
export type StayQuote = { changing: boolean; rooms: StayLine[] };
export type StayEvent = {
  bookingId: string; detailId: string; name: string | null; action: PartnerAction | 'CANCEL';
  note: string | null; refundAmount: number; createdAt: string;
};

export function stayActions(bookingId: string, token: string) {
  const path = '/bookings/' + encodeURIComponent(bookingId);
  const partner = '/api/partner' + path + '/stay';
  return {
    quote: () => apiRequest<StayQuote>('/api' + path + '/cancel-quote', { token }),
    cancel: (detailIds: string[], refundAmount: number) =>
      apiRequest<StayQuote>('/api' + path + '/cancel-rooms', { method: 'POST', token, body: { detailIds, refundAmount } }),
    rooms: () => apiRequest<StayQuote>(partner, { token }),
    act: (detailId: string, action: PartnerAction, note?: string) =>
      apiRequest<StayQuote>(partner, { method: 'POST', token, body: { detailId, action, note } }),
  };
}

export function stayEvents(token: string, admin: boolean, page: number) {
  return apiRequest<StayEvent[]>('/api/' + (admin ? 'admin' : 'bookings') + '/stay-events?page=' + page, { token });
}
