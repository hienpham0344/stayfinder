import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { stayApi, type AccommodationQuery, type ApiAccommodation } from '../../services/api';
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
      .catch((failure) => { if (active) setError(failure instanceof Error ? failure.message : 'Cannot load filters.'); });
    return () => { active = false; };
  }, [retry]);
  return { data, error, retry: () => setRetry((current) => current + 1) };
}

export function useGuestCatalog(query: AccommodationQuery & CatalogTrip) {
  const { catalog, catalogError, catalogLoading, catalogHasMore, refreshCatalog, loadMoreCatalog,
    setTrip, token, favoriteIds, checkFavoriteStatus, toggleFavorite } = useLiveState();
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState('');
  const changingFavorite = useRef(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [favoritesReady, setFavoritesReady] = useState(false);
  const [favoriteCheck, setFavoriteCheck] = useState(0);

  const [resolvedQuery, setResolvedQuery] = useState<AccommodationQuery | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    void refreshCatalog(query).then(() => { if (active) setResolvedQuery(query); });
    return () => { active = false; setResolvedQuery(null); };
  }, [query, refreshCatalog]));
  const loading = catalogLoading || resolvedQuery !== query;
  useFocusEffect(useCallback(() => {
    let active = true;
    setActionError(''); setFavoritesReady(false);
    if (token && !loading && !catalogError && catalog.length) {
      void checkFavoriteStatus(catalog.map((item) => item.id)).then(() => { if (active) setFavoritesReady(true); })
        .catch((failure) => { if (active) setActionError(failure instanceof Error ? failure.message : 'Cannot read your wishlist.'); });
    }
    return () => { active = false; };
  }, [catalog, token, checkFavoriteStatus, favoriteCheck, loading, catalogError]));

  const save = async (id: string) => {
    if (!token) { router.push('/auth/demo?mode=login' as never); return; }
    if (!favoritesReady || changingFavorite.current) return;
    changingFavorite.current = true;
    setBusyId(id); setActionError('');
    try { await toggleFavorite(id); }
    catch (failure) { setActionError(failure instanceof Error ? failure.message : 'Cannot update your wishlist.'); }
    finally { changingFavorite.current = false; setBusyId(''); }
  };
  const open = (stay: ApiAccommodation) => {
    const criteria = { checkIn: query.checkIn, checkOut: query.checkOut, guests: query.guests };
    setTrip({ ...criteria, accommodationId: stay.id, roomId: stay.matchedRoomId ?? '' });
    router.push(catalogDetailRoute(stay, criteria) as never);
  };
  const loadMore = async () => {
    setLoadingMore(true);
    try { await loadMoreCatalog(); } finally { setLoadingMore(false); }
  };
  return { catalog, catalogError, catalogLoading: loading, catalogHasMore, loadingMore, loadMore, open, actionError,
    retry: () => refreshCatalog(query), retryFavorites: () => setFavoriteCheck((current) => current + 1), favoriteIds,
    save, busyId, disableSave: !!busyId || (!!token && !favoritesReady) };
}
