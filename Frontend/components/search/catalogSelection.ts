import type { AccommodationQuery, ApiAccommodation } from '../../services/api';

export type CatalogTrip = { checkIn: string; checkOut: string; guests: number };
export type CatalogFilters = { typeId: string; featureIds: string[]; minPrice: string; maxPrice: string };
export const emptyCatalogFilters: CatalogFilters = { typeId: '', featureIds: [], minPrice: '', maxPrice: '' };

export function trackedFavoriteIds(
  catalog: readonly Pick<ApiAccommodation, 'id'>[], extraFavoriteIds: readonly string[] = [],
): string[] {
  const ids = [...catalog.map((item) => item.id), ...extraFavoriteIds];
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))].sort();
}

export function trackedFavoriteKey(ids: readonly string[]): string {
  return ids.join('\0');
}

export function areFavoritesReady(
  token: string | null | undefined, trackedKey: string, checked: { token: string; trackedKey: string } | null,
): boolean {
  return !token || trackedKey.length === 0 || (checked?.token === token && checked.trackedKey === trackedKey);
}

export function validPriceRange({ minPrice, maxPrice }: CatalogFilters) {
  const valid = (value: string) => value === '' || (/^\d+$/.test(value) && Number.isSafeInteger(Number(value)));
  return valid(minPrice) && valid(maxPrice) && (!minPrice || !maxPrice || Number(minPrice) <= Number(maxPrice));
}

export function catalogQuery(destination: string, trip: CatalogTrip, filters: CatalogFilters): AccommodationQuery & CatalogTrip {
  return {
    ...trip, q: destination.trim() || undefined,
    typeId: filters.typeId || undefined,
    featureIds: filters.featureIds.length ? filters.featureIds : undefined,
    minPrice: filters.minPrice === '' ? undefined : Number(filters.minPrice),
    maxPrice: filters.maxPrice === '' ? undefined : Number(filters.maxPrice),
  };
}

export function tripQuery(id: string, trip: CatalogTrip, roomId?: string | null) {
  const params = new URLSearchParams({ id, checkIn: trip.checkIn, checkOut: trip.checkOut, guests: String(trip.guests) });
  if (roomId) params.set('roomId', roomId);
  return params.toString();
}

export function catalogDetailRoute(stay: Pick<ApiAccommodation, 'id' | 'matchedRoomId'>, trip: CatalogTrip) {
  return `/room/detail?${tripQuery(stay.id, trip, stay.matchedRoomId)}`;
}
