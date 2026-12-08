import type { ApiPriceComparison } from '../services/api';

const PROVIDER_NAMES = {
  STAYFINDER: 'StayFinder',
  BOOKING: 'Booking.com',
  AGODA: 'Agoda',
} as const;

const formatVnd = (amount: number) => new Intl.NumberFormat('vi-VN', {
  style: 'currency', currency: 'VND', maximumFractionDigits: 0,
}).format(amount);

export type PriceComparisonRow = {
  provider: string;
  status: 'AVAILABLE' | 'UNAVAILABLE';
  totalText: string;
  detailText: string;
  bestValue: boolean;
};

export function buildPriceComparisonRows(comparison: ApiPriceComparison): PriceComparisonRow[] {
  return comparison.quotes.map((quote) => ({
    provider: PROVIDER_NAMES[quote.provider],
    status: quote.status,
    totalText: quote.status === 'AVAILABLE' && quote.totalPrice != null
      ? formatVnd(quote.totalPrice)
      : 'Không có báo giá',
    detailText: quote.status === 'AVAILABLE' && quote.pricePerNight != null
      ? `${formatVnd(quote.pricePerNight)} / đêm · ${comparison.nights} đêm`
      : quote.message,
    bestValue: quote.bestValue,
  }));
}
