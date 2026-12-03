import type { ApiBooking, ApiBookingDetail } from '../../services/api';

const GROUPS = { PENDING: 'upcoming', CONFIRMED: 'upcoming', COMPLETED: 'completed', CANCELLED: 'cancelled' } as const;

export function bookingTab(status: ApiBooking['status']) {
  return GROUPS[status];
}

export function bookingStatusText(booking: Pick<ApiBooking, 'status' | 'expiresAt' | 'cancellationReason'>, now: number) {
  switch (booking.status) {
    case 'PENDING': return booking.expiresAt && Date.parse(booking.expiresAt) <= now ? 'Hết hạn thanh toán' : 'Chờ thanh toán';
    case 'CONFIRMED': return 'Đã xác nhận';
    case 'COMPLETED': return 'Hoàn tất';
    case 'CANCELLED': return booking.cancellationReason === 'EXPIRED' ? 'Đã hủy do hết hạn' : 'Đã hủy';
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
