import type { AccommodationQuery, ApiAccommodation, ApiPage } from '../services/api';

export function catalogKey(query: AccommodationQuery) {
  const { q, typeId, featureIds, minPrice, maxPrice, checkIn, checkOut, guests, sort = 'createdAt', direction = 'desc' } = query;
  return JSON.stringify([q, typeId, [...(featureIds ?? [])].sort(), minPrice, maxPrice, checkIn, checkOut, guests, sort, direction]);
}

type CatalogSnapshot = {
  items: ApiAccommodation[];
  page: number;
  firstIds: string[];
  total: number;
  hasMore: boolean;
  pending: 'refresh' | 'more' | null;
  error: string;
  moreError: string;
};
const initial: CatalogSnapshot = { items: [], page: -1, firstIds: [], total: 0, hasMore: false, pending: null, error: '', moreError: '' };
type PageLoader = (page: number, filters: AccommodationQuery) => Promise<ApiPage<ApiAccommodation>>;

export function createCatalogCache(load: PageLoader, updateLookup: (items: ApiAccommodation[]) => void) {
  const entries = new Map<string, CatalogSnapshot>();
  const listeners = new Map<string, Set<() => void>>();
  const get = (key: string) => entries.get(key) ?? initial;

  function publish(key: string, snapshot: CatalogSnapshot) {
    entries.delete(key);
    entries.set(key, snapshot);
    if (entries.size > 12) {
      for (const candidate of entries.keys()) {
        if (candidate !== key && !listeners.has(candidate)) {
          entries.delete(candidate);
          if (entries.size <= 12) break;
        }
      }
    }
    listeners.get(key)?.forEach((listener) => listener());
  }

  async function request(filters: AccommodationQuery, mode: 'refresh' | 'more') {
    const key = catalogKey(filters);
    const current = get(key);
    if (current.pending === 'refresh' || (mode === 'more' && (current.pending || !current.hasMore))) return;
    const pending = { ...current, pending: mode, error: '', moreError: '' };
    publish(key, pending);
    try {
      const page = await load(mode === 'refresh' ? 0 : current.page + 1, filters);
      if (get(key) !== pending) return;
      const unique = new Map((mode === 'more' ? current.items : []).map((item) => [item.id, item]));
      for (const item of page.content) unique.set(item.id, item);
      const firstIds = mode === 'refresh' ? [...unique.keys()] : current.firstIds;
      const total = mode === 'refresh' ? page.totalElements : current.total;
      let cursor = page.number;
      // Keep the scrollable tail on refocus only if its first-page boundary still matches.
      if (mode === 'refresh' && current.page > 0 && current.page < page.totalPages &&
          current.total === total && current.firstIds.length === firstIds.length &&
          current.firstIds.every((id, index) => id === firstIds[index])) {
        for (const item of current.items.slice(firstIds.length)) unique.set(item.id, item);
        cursor = current.page;
      }
      publish(key, { ...pending, items: [...unique.values()], page: cursor, firstIds, total,
        hasMore: cursor + 1 < page.totalPages, pending: null });
      const byId = new Map<string, ApiAccommodation>();
      for (const entry of entries.values()) {
        for (const stay of entry.items) byId.set(stay.id, stay);
      }
      updateLookup([...byId.values()]);
    } catch (failure) {
      if (get(key) !== pending) return;
      const message = failure instanceof Error ? failure.message : 'Không thể tải danh sách chỗ ở.';
      publish(key, { ...pending, pending: null, error: mode === 'refresh' ? message : '',
        moreError: mode === 'more' ? message : '' });
    }
  }

  function subscribe(key: string, listener: () => void) {
    const group = listeners.get(key) ?? new Set();
    group.add(listener);
    listeners.set(key, group);
    return () => {
      group.delete(listener);
      if (!group.size) listeners.delete(key);
    };
  }

  return { get, request, subscribe };
}
