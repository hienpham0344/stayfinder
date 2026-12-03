import { demoComparisonRoomIds, type RoomOfferSearch } from '../services/roomPriceComparison';
import type { BookingDraft } from './frontendState';

type ComparisonTrip = Pick<BookingDraft, 'checkIn' | 'checkOut' | 'rooms' | 'adults' | 'children'>;

export function demoRoomOffer(tierId: string | undefined, trip: ComparisonTrip): {
  search: RoomOfferSearch | null; unavailableReason?: string;
} {
  if (trip.rooms !== 1 || trip.children > 0) {
    return { search: null, unavailableReason: 'So sánh giá áp dụng cho một phòng, chỉ gồm người lớn.' };
  }
  const roomId = tierId && demoComparisonRoomIds[tierId];
  if (!roomId) {
    return { search: null, unavailableReason: 'Hạng phòng này chưa có mã đối chiếu với nguồn giá.' };
  }
  return { search: { roomId, checkIn: trip.checkIn, checkOut: trip.checkOut, adults: trip.adults, rooms: 1, currency: 'VND' } };
}
