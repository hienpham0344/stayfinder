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
