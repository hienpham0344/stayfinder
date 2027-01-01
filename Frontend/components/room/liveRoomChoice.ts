import type { ApiRoom } from '../../services/api';

export type { CatalogTrip as TravelParty } from '../search/catalogSelection';
export type PricedRoom = ApiRoom & { price: number; capacity: number };

export function isBookableRoom(room: ApiRoom, accommodationId: string, guests: number): room is PricedRoom {
  return room.accommodationId === accommodationId && room.status.toUpperCase() === 'AVAILABLE'
    && typeof room.price === 'number' && Number.isSafeInteger(room.price) && room.price > 0
    && typeof room.capacity === 'number' && room.capacity >= guests;
}

export function roomForTrip(rows: ApiRoom[], accommodationId: string, guests: number, preferredId?: string) {
  return rows.filter((room): room is PricedRoom => isBookableRoom(room, accommodationId, guests))
    .find((room) => !preferredId || room.id === preferredId);
}

export function selectedRooms(rows: ApiRoom[], accommodationId: string, ids: string[], guests: number) {
  const rooms = rows.filter((room): room is PricedRoom =>
    ids.includes(room.id) && isBookableRoom(room, accommodationId, 1));
  const capacity = rooms.reduce((total, room) => total + room.capacity, 0);
  const nightly = rooms.reduce((total, room) => total + room.price, 0);
  const ready = ids.length > 0 && ids.length <= guests && new Set(ids).size === ids.length
    && rooms.length === ids.length && capacity >= guests && Number.isSafeInteger(nightly);
  return { rooms, capacity, nightly, ready };
}
