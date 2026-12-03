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
