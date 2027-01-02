import type { ApiRoom } from '../../services/api';

export type { CatalogTrip as TravelParty } from '../search/catalogSelection';
export type PricedRoom = ApiRoom & { price: number; capacity: number };

export function stayPriceChanged(selectedTotal: number | null | undefined, quote: { subtotal: number }) {
  return selectedTotal != null && selectedTotal !== quote.subtotal;
}

export function isBookableRoom(room: ApiRoom, accommodationId: string, guests: number): room is PricedRoom {
  return room.accommodationId === accommodationId && room.status.toUpperCase() === 'AVAILABLE'
    && typeof room.price === 'number' && Number.isSafeInteger(room.price) && room.price > 0
    && (room.stayTotal == null || (Number.isSafeInteger(room.stayTotal) && room.stayTotal > 0))
    && typeof room.capacity === 'number' && Number.isSafeInteger(room.capacity) && room.capacity >= guests;
}

export function roomForTrip(rows: ApiRoom[], accommodationId: string, guests: number, preferredId?: string) {
  return rows.filter((room): room is PricedRoom => isBookableRoom(room, accommodationId, guests))
    .find((room) => !preferredId || room.id === preferredId);
}

export function selectedRooms(rows: ApiRoom[], accommodationId: string, ids: string[], guests: number, nights = 1) {
  // Checkout uses the first selected ID as the primary room, independent of catalog order.
  const byId = new Map(rows.map(room => [room.id, room]));
  const rooms = ids.map(id => byId.get(id)).filter((room): room is PricedRoom =>
    !!room && isBookableRoom(room, accommodationId, 1));
  const capacity = rooms.reduce((total, room) => total + room.capacity, 0);
  const nightly = rooms.reduce((total, room) => total + room.price, 0);
  const stayTotal = rooms.reduce((total, room) => total + (room.stayTotal ?? room.price * nights), 0);
  const ready = Number.isSafeInteger(guests) && ids.length > 0 && ids.length <= guests && new Set(ids).size === ids.length
    && Number.isSafeInteger(nights) && nights > 0 && Number.isSafeInteger(stayTotal)
    && rooms.length === ids.length && capacity >= guests && Number.isSafeInteger(nightly);
  return { rooms, capacity, nightly, stayTotal, ready };
}
