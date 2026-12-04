import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { stayApi, type AccommodationQuery, type ApiAccommodation } from '../../services/api';
import { catalogKey } from '../../state/catalogCache';
import { useAppNotice } from '../ui/AppNotice';
import { useLiveState } from '../../state/LiveState';
import { catalogDetailRoute, type CatalogTrip } from './catalogSelection';

export function useCatalogMetadata() {
  const [data, setData] = useState<Awaited<ReturnType<typeof stayApi.catalogMetadata>> | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    void stayApi.catalogMetadata().then((value) => { if (active) setData(value); })
      .catch((failure) => { if (active) setError(failure instanceof Error ? failure.message : "Không thể tải bộ lọc."); });
    return () => { active = false; };
  }, [retry]);
  return { data, error, retry: () => setRetry((current) => current + 1) };
}

export function useGuestCatalog(query: AccommodationQuery & CatalogTrip) {
  const { catalogCache, setTrip, token, favoriteIds, checkFavoriteStatus, toggleFavorite } = useLiveState();
  const notify = useAppNotice();
  const key = catalogKey(query);
  const subscribe = useCallback((listener: () => void) => catalogCache.subscribe(key, listener), [catalogCache, key]);
  const snapshot = useCallback(() => catalogCache.get(key), [catalogCache, key]);
  const result = useSyncExternalStore(subscribe, snapshot, snapshot);
  const catalog = result.items;
  const retry = useCallback(() => catalogCache.request(query, 'refresh'), [catalogCache, query]);
  useFocusEffect(useCallback(() => { void retry(); }, [retry]));
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState('');
  const changingFavorite = useRef(false);
  const [checked, setChecked] = useState<{ token: string; items: ApiAccommodation[] } | null>(null);
  const favoritesReady = checked?.token === token && checked.items === catalog;
  const [favoriteCheck, setFavoriteCheck] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    setActionError(''); setChecked(null);
    if (token && catalog.length) {
      void checkFavoriteStatus(catalog.map((item) => item.id)).then(() => { if (active) setChecked({ token, items: catalog }); })
        .catch((failure) => { if (active) setActionError(failure instanceof Error ? failure.message : "Không thể tải danh sách đã lưu."); });
    }
    return () => { active = false; };
  }, [catalog, token, checkFavoriteStatus, favoriteCheck]));

  const saveSession = useRef(0);
  useFocusEffect(useCallback(() => {
    saveSession.current += 1;
    changingFavorite.current = false;
    setBusyId('');
    return () => { saveSession.current += 1; };
  }, [token]));

  const save = async (id: string) => {
    if (!token) { router.push('/auth/demo?mode=login' as never); return; }
    if (!favoritesReady || changingFavorite.current) return;
    changingFavorite.current = true;
    setBusyId(id); setActionError('');
    const session = saveSession.current;
    try {
      await toggleFavorite(id);
      if (session === saveSession.current) notify(favoriteIds.includes(id) ? 'Đã bỏ lưu chỗ ở.' : 'Đã lưu vào danh sách yêu thích.');
    } catch (failure) {
      if (session === saveSession.current) setActionError(failure instanceof Error ? failure.message : "Không thể cập nhật danh sách đã lưu.");
    }
    finally {
      if (session === saveSession.current) {
        changingFavorite.current = false;
        setBusyId('');
      }
    }
  };
  const open = (stay: ApiAccommodation) => {
    const criteria = { checkIn: query.checkIn, checkOut: query.checkOut, guests: query.guests };
    setTrip({ ...criteria, accommodationId: stay.id, roomId: stay.matchedRoomId ?? '' });
    router.push(catalogDetailRoute(stay, criteria) as never);
  };
  return { catalog, catalogError: result.error, catalogLoading: result.page < 0 && !result.error,
    hasResult: result.page >= 0, refreshing: result.pending === 'refresh' && result.page >= 0,
    catalogHasMore: result.hasMore, moreError: result.moreError, loadingMore: result.pending === 'more',
    loadMore: () => catalogCache.request(query, 'more'), retry, open, actionError,
    retryFavorites: () => setFavoriteCheck((current) => current + 1), favoriteIds,
    save, busyId, disableSave: !!busyId || (!!token && !favoritesReady) };
}
