import { validTravelDates } from './frontendState.ts';

export type AccommodationSortField = 'createdAt' | 'basePrice' | 'name';
export type SortDirection = 'asc' | 'desc';
export type LiveSortPresetId = 'newest' | 'price_asc' | 'price_desc' | 'name_asc';

export type LiveSortPreset = {
  id: LiveSortPresetId;
  label: string;
  sort: AccommodationSortField;
  direction: SortDirection;
};

export const LIVE_SEARCH_SORT_OPTIONS: readonly LiveSortPreset[] = [
  { id: 'newest', label: 'Mới nhất', sort: 'createdAt', direction: 'desc' },
  { id: 'price_asc', label: 'Giá thấp → cao', sort: 'basePrice', direction: 'asc' },
  { id: 'price_desc', label: 'Giá cao → thấp', sort: 'basePrice', direction: 'desc' },
  { id: 'name_asc', label: 'Tên A → Z', sort: 'name', direction: 'asc' },
] as const;

export function resolveLiveSearchSort(presetId: LiveSortPresetId = 'newest'): {
  sort: AccommodationSortField;
  direction: SortDirection;
} {
  const found = LIVE_SEARCH_SORT_OPTIONS.find((option) => option.id === presetId) ?? LIVE_SEARCH_SORT_OPTIONS[0];
  return { sort: found.sort, direction: found.direction };
}

export type RecommendationsQueryInput = {
  limit?: number;
  checkIn?: string;
  checkOut?: string;
  guests?: number;
};

export function buildRecommendationsQuery(input: RecommendationsQueryInput = {}): string {
  const limit = Number.isInteger(input.limit) && (input.limit ?? 0) > 0
    ? Math.min(20, Math.max(1, Number(input.limit)))
    : 6;
  const guests = Number.isInteger(input.guests) && (input.guests ?? 0) >= 1
    ? Math.min(100, Number(input.guests))
    : 1;
  const params = new URLSearchParams({ limit: String(limit), guests: String(guests) });
  if (input.checkIn && input.checkOut && validTravelDates(input.checkIn, input.checkOut)) {
    params.set('checkIn', input.checkIn);
    params.set('checkOut', input.checkOut);
  }
  return params.toString();
}

export const ADMIN_BOOKING_STATUS_FILTERS = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'PENDING', label: 'Chờ thanh toán' },
  { value: 'CONFIRMED', label: 'Đã xác nhận' },
  { value: 'COMPLETED', label: 'Hoàn thành' },
  { value: 'CANCELLED', label: 'Đã hủy' },
] as const;

export const ADMIN_PAYMENT_STATUS_FILTERS = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'PENDING', label: 'Đang chờ' },
  { value: 'SUCCESS', label: 'Thành công' },
  { value: 'FAILED', label: 'Thất bại' },
  { value: 'REFUNDED', label: 'Đã hoàn tiền' },
] as const;

export type StatusBadgePalette = {
  label: string;
  bg: string;
  text: string;
  border: string;
};

export function adminBookingStatusBadge(status: string): StatusBadgePalette {
  switch (status) {
    case 'CONFIRMED':
      return { label: 'Đã xác nhận', bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' };
    case 'COMPLETED':
      return { label: 'Hoàn thành', bg: '#EFF6FF', text: '#1D4ED8', border: '#BFDBFE' };
    case 'CANCELLED':
      return { label: 'Đã hủy', bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA' };
    case 'PENDING':
    default:
      return { label: 'Chờ thanh toán', bg: '#FFFBEB', text: '#B45309', border: '#FDE68A' };
  }
}

export function adminPaymentStatusBadge(status: string): StatusBadgePalette {
  switch (status) {
    case 'SUCCESS':
      return { label: 'Thành công', bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' };
    case 'FAILED':
      return { label: 'Thất bại', bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA' };
    case 'REFUNDED':
      return { label: 'Đã hoàn tiền', bg: '#F3E8FF', text: '#7E22CE', border: '#E9D5FF' };
    case 'PENDING':
    default:
      return { label: 'Đang chờ', bg: '#FFFBEB', text: '#B45309', border: '#FDE68A' };
  }
}
