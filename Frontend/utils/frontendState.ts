import type { RoomTier, Stay } from '../types/stay';

export type BookingDraft = {
  stayId: string; tierId: string; checkIn: string; checkOut: string;
  adults: number; children: number; rooms: number;
  name: string; email: string; phone: string; request: string; rewardApplied: boolean;
};
export type BookingQuote = { nights: number; rate: number; roomTotal: number; fees: number; discount: number; pointsUsed: number; total: number };
export type RewardSpend = { id: string; title: string; points: number };
export type RewardAccount = { points: number; spends: RewardSpend[] };
export function spendRewardPoints(account: RewardAccount, spend: RewardSpend): RewardAccount {
  if (!Number.isSafeInteger(spend.points) || spend.points <= 0 || spend.points > account.points || account.spends.some((entry) => entry.id === spend.id)) return account;
  return { points: account.points - spend.points, spends: [spend, ...account.spends] };
}
export type DemoBooking = BookingDraft & {
  id: string; quote: BookingQuote; status: 'upcoming' | 'completed' | 'cancelled';
  paymentMethod: string; review?: { rating: number; comment: string };
};
export type SearchFilters = {
  destination: string; adults: number; children: number; rooms: number;
  minPrice: number; maxPrice: number; rating: number; types: Stay['type'][];
  amenities: string[]; sortBy: 'recommended' | 'price' | 'rating';
};

export const HO_CHI_MINH_OFFSET_MS = 7 * 3600_000;

export function dateKey(date: Date = new Date()): string {
  const ict = new Date(date.getTime() + HO_CHI_MINH_OFFSET_MS);
  return `${ict.getUTCFullYear()}-${String(ict.getUTCMonth() + 1).padStart(2, '0')}-${String(ict.getUTCDate()).padStart(2, '0')}`;
}

export function todayInHoChiMinh(now: Date | number = new Date()): string {
  return dateKey(typeof now === 'number' ? new Date(now) : now);
}

export function addTravelDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  return `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, '0')}-${String(utc.getUTCDate()).padStart(2, '0')}`;
}

export function parseTravelDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null;
  return new Date(utc.getTime() + 5 * 3600_000); // 05:00 UTC = 12:00 Asia/Ho_Chi_Minh noon
}
export function travelNights(start: string, end: string) {
  const from = parseTravelDate(start); const to = parseTravelDate(end);
  if (!from || !to) return 0;
  return Math.round((fromToUtcDay(end) - fromToUtcDay(start)) / 86400000);
}
function fromToUtcDay(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
export function validTravelDates(start: string, end: string, today = new Date()) {
  return !!parseTravelDate(start) && start >= dateKey(today) && travelNights(start, end) > 0;
}
export function canPayBooking(status: string, expiresAt: string | null, now: number) {
  return status === 'PENDING' && (expiresAt === null || now < Date.parse(expiresAt));
}
export function canCancelConfirmedBooking(status: string, checkInDate: string | null | undefined, now: Date | number = new Date()) {
  if (status !== 'CONFIRMED' || !checkInDate || !parseTravelDate(checkInDate)) return false;
  return checkInDate > todayInHoChiMinh(now);
}
export const MAX_PAGINATION_OFFSET = 10_000;
export function capPaginationPages(totalPages: number, pageSize = 20): number {
  const safeSize = Math.max(1, Math.floor(pageSize));
  const maxPages = Math.max(1, Math.floor(MAX_PAGINATION_OFFSET / safeSize));
  return Math.max(0, Math.min(Math.floor(totalPages), maxPages));
}
export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}
export function validatePasswordBytes(password: string, minChars = 8): string {
  if (password.length < minChars) return `Mật khẩu cần ít nhất ${minChars} ký tự.`;
  if (utf8ByteLength(password) > 72) return 'Mật khẩu tối đa 72 byte UTF-8 (ký tự tiếng Việt có dấu chiếm nhiều byte).';
  return '';
}

export function createDraft(today = new Date()): BookingDraft {
  const todayYmd = dateKey(today);
  const checkIn = addTravelDays(todayYmd, 1);
  const checkOut = addTravelDays(checkIn, 3);
  return { stayId: '', tierId: '', checkIn, checkOut, adults: 2, children: 0, rooms: 1, name: '', email: '', phone: '', request: '', rewardApplied: false };
}
export function roomCanHost(room: RoomTier, party: Pick<BookingDraft, 'rooms' | 'adults' | 'children'>) {
  return Number.isInteger(party.rooms) && Number.isInteger(party.adults) && Number.isInteger(party.children) && party.rooms > 0 && party.adults >= 1 && party.children >= 0 && room.availableCount >= party.rooms && room.maxGuests * party.rooms >= party.adults + party.children;
}
export function availableRoom(stay: Stay, party: Pick<BookingDraft, 'rooms' | 'adults' | 'children'>, preferredId?: string) {
  const rooms = stay.roomTiers?.filter((room) => roomCanHost(room, party)) ?? [];
  return rooms.find((room) => room.id === preferredId) ?? rooms.reduce<RoomTier | undefined>((best, room) => !best || room.pricePerNight < best.pricePerNight ? room : best, undefined);
}
export function quoteBooking(stay: Stay, draft: BookingDraft, points: number): BookingQuote {
  const room = stay.roomTiers?.find((item) => item.id === draft.tierId);
  if (!room || !roomCanHost(room, draft)) throw new Error('Chọn phòng còn trống và đủ chỗ cho số khách.');
  const nights = travelNights(draft.checkIn, draft.checkOut);
  if (nights < 1) throw new Error('Vui lòng chọn ngày lưu trú hợp lệ.');
  const roomTotal = Math.round(room.pricePerNight * nights * draft.rooms);
  const fees = Math.round((stay.cleaningFee + stay.serviceFee) * draft.rooms);
  const pointsUsed = draft.rewardApplied && points >= 2500 ? Math.min(2500, Math.floor((roomTotal + fees) / 100)) : 0;
  const discount = pointsUsed * 100;
  return { nights, rate: room.pricePerNight, roomTotal, fees, discount, pointsUsed, total: Math.max(0, roomTotal + fees - discount) };
}
const VND_FORMAT = new Intl.NumberFormat('vi-VN');
export const formatMoney = (amount: number, _decimals = false) => `${VND_FORMAT.format(Math.round(amount))} ₫`;
export function formatDateRange(start: string, end: string) {
  const from = parseTravelDate(start); const to = parseTravelDate(end);
  if (!from || !to) return 'Chọn ngày lưu trú';
  const crossYear = from.getFullYear() !== to.getFullYear();
  const format = new Intl.DateTimeFormat('vi-VN', { month: 'short', day: 'numeric', ...(crossYear ? { year: 'numeric' } : {}) });
  return `${format.format(from)} – ${format.format(to)}${crossYear ? '' : `, ${to.getFullYear()}`}`;
}
export const toggleSaved = (ids: string[], id: string) => ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
export const confirmBooking = (bookings: DemoBooking[], booking: DemoBooking) => bookings.some((item) => item.id === booking.id) ? bookings : [booking, ...bookings];
export const cancelBooking = (bookings: DemoBooking[], id: string) => bookings.map((item) => item.id === id && item.status === 'upcoming' ? { ...item, status: 'cancelled' as const } : item);
export function reviewBooking(bookings: DemoBooking[], id: string, rating: number, comment: string) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !comment.trim()) return bookings;
  return bookings.map((item) => item.id === id && item.status === 'completed' ? { ...item, review: { rating, comment: comment.trim() } } : item);
}
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');
export function filterCatalog(stays: Stay[], filters: SearchFilters) {
  const destination = normalize(filters.destination.split(',')[0]);
  const filtered = stays.flatMap((stay) => {
    const room = availableRoom({ ...stay, roomTiers: stay.roomTiers?.filter((tier) => tier.pricePerNight >= filters.minPrice && tier.pricePerNight <= filters.maxPrice) }, filters);
    const matches =
    (!destination || normalize(`${stay.title} ${stay.location.city} ${stay.location.province}`).includes(destination)) &&
    stay.rating >= filters.rating && (!filters.types.length || filters.types.includes(stay.type)) &&
    filters.amenities.every((amenity) => stay.amenities.some((item) => normalize(item.id) === normalize(amenity) || normalize(item.name).includes(normalize(amenity))));
    return matches && room ? [{ ...stay, pricePerNight: room.pricePerNight, matchedTierId: room.id }] : [];
  });
  return filters.sortBy === 'price' ? filtered.sort((a, b) => a.pricePerNight - b.pricePerNight) : filters.sortBy === 'rating' ? filtered.sort((a, b) => b.rating - a.rating) : filtered;
}
