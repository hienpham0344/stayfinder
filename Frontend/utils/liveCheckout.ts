import type { ApiBooking, ApiPayment } from '../services/api';

export function reservationStatus(booking: Pick<ApiBooking, 'status' | 'expiresAt' | 'cancellationReason'>, now: number) {
  if (booking.status === 'CANCELLED') return booking.cancellationReason === 'EXPIRED' ? 'EXPIRED' : 'CANCELLED';
  if (booking.status !== 'PENDING') return booking.status;
  if (booking.expiresAt !== null && !(Date.parse(booking.expiresAt) > now)) return 'EXPIRED';
  return 'PENDING';
}

export function transferForBooking(booking: ApiBooking, payment: ApiPayment, now: number) {
  return reservationStatus(booking, now) === 'PENDING'
    && payment.bookingId === booking.id && payment.status === 'PENDING'
    && Number.isSafeInteger(payment.amount) && payment.amount > 0 && payment.amount === booking.totalPrice
    && !!payment.receivingAccountNumber?.trim() && !!payment.paymentCode?.trim();
}

export function bookingPath(page: 'checkout' | 'confirmation', bookingId?: string) {
  return '/booking/' + page + (bookingId ? '?bookingId=' + encodeURIComponent(bookingId) : '');
}

export const SEPAY_SANDBOX_URL = 'http://127.0.0.1:49518';
const localHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function shouldShowSepaySandboxHelper(apiBaseUrl: string, isDev = false): boolean {
  if (isDev) return true;
  if (typeof apiBaseUrl !== 'string' || !apiBaseUrl.trim()) return false;
  try {
    const parsed = new URL(apiBaseUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return localHosts.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}
