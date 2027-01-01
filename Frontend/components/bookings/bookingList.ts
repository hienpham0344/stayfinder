import type { ApiBooking, ApiBookingDetail } from '../../services/api.ts';
import { canCancelConfirmedBooking, canPayBooking } from '../../utils/frontendState.ts';

const GROUPS = { PENDING: 'upcoming', CONFIRMED: 'upcoming', COMPLETED: 'completed', CANCELLED: 'cancelled' } as const;

export function isExpiredPendingHold(
  booking: Pick<ApiBooking, 'status' | 'expiresAt'>,
  now = Date.now(),
): boolean {
  return booking.status === 'PENDING' && booking.expiresAt !== null && Date.parse(booking.expiresAt) <= now;
}

export function bookingTab(
  bookingOrStatus: Pick<ApiBooking, 'status' | 'expiresAt'> | ApiBooking['status'],
  now = Date.now(),
) {
  if (typeof bookingOrStatus === 'string') return GROUPS[bookingOrStatus];
  if (isExpiredPendingHold(bookingOrStatus, now)) return 'cancelled';
  return GROUPS[bookingOrStatus.status];
}

export function earliestCheckInDate(details: readonly Pick<ApiBookingDetail, 'checkInDate'>[]): string | null {
  let earliest: string | null = null;
  for (const detail of details) {
    if (detail.checkInDate && (!earliest || detail.checkInDate < earliest)) {
      earliest = detail.checkInDate;
    }
  }
  return earliest;
}

export function canCancelLiveBooking(
  booking: Pick<ApiBooking, 'status' | 'expiresAt' | 'details'>,
  now = Date.now(),
): boolean {
  if (booking.status === 'PENDING') return canPayBooking(booking.status, booking.expiresAt, now);
  if (booking.status === 'CONFIRMED') return canCancelConfirmedBooking(booking.status, earliestCheckInDate(booking.details), now);
  return false;
}

export function bookingStatusText(booking: Pick<ApiBooking, 'status' | 'expiresAt' | 'cancellationReason'>, now: number) {
  switch (booking.status) {
    case 'PENDING': return isExpiredPendingHold(booking, now) ? 'Hết hạn giữ chỗ' : 'Chờ thanh toán';
    case 'CONFIRMED': return 'Đã xác nhận';
    case 'COMPLETED': return 'Hoàn tất';
    case 'CANCELLED': return booking.cancellationReason === 'EXPIRED' ? 'Hết hạn giữ chỗ' : 'Đã hủy';
  }
}

export function snapshotTitle(booking: Pick<ApiBooking, 'details'>) {
  const names = booking.details.map((detail) => detail.accommodationName).filter(Boolean);
  return [...new Set(names)].join(' · ') || 'Đơn đặt phòng';
}

export function reviewProperties(details: ApiBookingDetail[]) {
  const properties = new Map<string, string>();
  for (const detail of details) {
    if (detail.accommodationId) properties.set(detail.accommodationId, detail.accommodationName || detail.accommodationId);
  }
  return properties;
}
