import { tripQuery } from '../search/catalogSelection';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { stayApi } from '../../services/api';
import { useLiveState } from '../../state/LiveState';
import { travelNights, validTravelDates } from '../../utils/frontendState';
import { ComparePricesModal } from './ComparePricesModal';
import { roomForTrip, type PricedRoom, type TravelParty } from './liveRoomChoice';
import { useCatalogPages } from './useCatalogPages';

export function useRoomRoute() {
  const params = useLocalSearchParams<{ id?: string; roomId?: string; checkIn?: string; checkOut?: string; guests?: string }>();
  const { trip } = useLiveState();
  const id = typeof params.id === 'string' ? params.id : '';
  const hasRoutedDates = params.checkIn !== undefined || params.checkOut !== undefined;
  return {
    id,
    preferredId: typeof params.roomId === 'string' ? params.roomId : undefined,
    party: {
      checkIn: hasRoutedDates ? String(params.checkIn ?? '') : trip.checkIn,
      checkOut: hasRoutedDates ? String(params.checkOut ?? '') : trip.checkOut,
      guests: params.guests === undefined ? trip.guests : Number(params.guests),
    },
  };
}

export function useAvailableRooms(id: string, party: TravelParty, preferredId?: string, splitParty = false) {
  const { checkIn, checkOut, guests } = party;
  const valid = validTravelDates(checkIn, checkOut) && travelNights(checkIn, checkOut) <= 365
    && Number.isInteger(guests) && guests >= 1 && guests <= 100;
  const load = useCallback((page: number) => stayApi.rooms(id, checkIn, checkOut, splitParty ? 1 : guests, { page }), [id, checkIn, checkOut, guests, splitParty]);
  const inventory = useCatalogPages(valid && id ? tripQuery(id, party, preferredId) : '', load, preferredId);
  const room = roomForTrip(inventory.items, id, guests, preferredId);
  return { ...inventory, valid, room };
}

export function useRoomCheckout(party: TravelParty) {
  const { token, setTrip } = useLiveState();
  return (room: PricedRoom, roomIds?: string[], stayTotal = room.stayTotal ?? room.price * travelNights(party.checkIn, party.checkOut)) => {
    setTrip({ ...party, accommodationId: room.accommodationId, roomId: room.id, roomIds, stayTotal });
    router.push(token ? '/booking/checkout' : '/auth/demo?mode=login&returnTo=%2Fbooking%2Fcheckout');
  };
}

export function LiveRoomComparison({ visible, onClose, room, party, reason, checkoutNote, onBook }: {
  visible: boolean; onClose: () => void; room?: PricedRoom; party: TravelParty;
  reason?: string; checkoutNote?: string; onBook: (room: PricedRoom) => void;
}) {
  return <ComparePricesModal visible={visible} onClose={onClose} roomName={room?.name ?? 'Phòng đã chọn'}
    mockRoom={room}
    search={room ? { accommodationId: room.accommodationId, roomId: room.id, checkIn: party.checkIn, checkOut: party.checkOut, adults: party.guests, rooms: 1, currency: 'VND' } : null}
    unavailableReason={reason ?? 'Chưa có báo giá so sánh cho phòng này.'}
    checkoutNote={checkoutNote ?? 'Mã khuyến mãi của Đối tác và voucher điểm thưởng StayFinder sẽ được áp dụng thêm tại bước Thanh toán.'}
    onContinueBooking={room ? () => { onClose(); onBook(room); } : undefined} />;
}
