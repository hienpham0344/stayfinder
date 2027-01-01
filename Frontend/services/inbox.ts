import { apiRequest } from './api.ts';

export type Notice = {
  id: string; title: string; body: string; createdAt: string; readAt?: string | null;
  bookingId?: string | null; caseId?: string | null;
};
type Contact = { name: string; email?: string; phone?: string };

export const inbox = {
  list: (token: string, page: number) => apiRequest<Notice[]>('/api/notifications?page=' + page, {token}),
  read: (token: string, id: string) => apiRequest<boolean>('/api/notifications/' + encodeURIComponent(id) + '/read', {token, method:'POST'}),
  contacts: (token: string, id: string) => apiRequest<Contact[]>('/api/support/bookings/' + encodeURIComponent(id) + '/contacts', {token}),
};
