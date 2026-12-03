import React, { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { View } from 'react-native';
import { type ApiAccommodation, stayApi } from '../../services/api';
import { useLiveState } from '../../state/LiveState';
import { liveCardData } from '../home/PropertyCardData';
import { LiveMessage } from '../live/LiveUi';
import { catalogDetailRoute } from '../search/catalogSelection';
import { Button } from '../ui/Button';
import { WishlistLayout } from './WishlistExperience';

export function ApiWishlist() {
  const { user, token } = useLiveState();
  if (token && user) return <SavedStays key={user.id} token={token} />;
  return <WishlistLayout stays={[]} onOpen={() => {}} onRemove={() => {}} empty={<View>
    <LiveMessage text="Sign in to see your saved stays." />
    <Button title="Sign in" onPress={() => router.push('/auth/demo?mode=login&returnTo=%2Fwishlist')} />
  </View>} />;
}

function SavedStays({ token }: { token: string }) {
  const { trip, setTrip, removeFavorite, addFavorite } = useLiveState();
  const [saved, setSaved] = useState<ApiAccommodation[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [readError, setReadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [lastRemoved, setLastRemoved] = useState<ApiAccommodation | null>(null);
  const page = useRef(0);
  const generation = useRef(0);
  const mutation = useRef(false);
  const morePending = useRef(false);
  const active = useRef(false);

  const reload = useCallback(async () => {
    const request = ++generation.current;
    morePending.current = false;
    setLoading(true); setLoadingMore(false); setReadError('');
    try {
      const result = await stayApi.wishlistPage(token);
      if (request !== generation.current) return;
      setSaved(result.content); page.current = result.number;
      setHasMore(!result.last && result.number + 1 < result.totalPages);
    } catch (failure) {
      if (request === generation.current) setReadError(failure instanceof Error ? failure.message : 'Unable to load saved stays.');
    } finally { if (request === generation.current) setLoading(false); }
  }, [token]);

  useFocusEffect(useCallback(() => {
    active.current = true; setActionBusy(mutation.current); setLastRemoved(null); setActionError('');
    void reload();
    return () => { active.current = false; generation.current += 1; };
  }, [reload]));

  const more = async () => {
    if (loading || !hasMore || morePending.current || mutation.current) return;
    const request = generation.current;
    morePending.current = true; setLoadingMore(true); setReadError('');
    try {
      const result = await stayApi.wishlistPage(token, page.current + 1);
      if (request !== generation.current) return;
      setSaved((items) => [...items, ...result.content.filter((next) => !items.some((old) => old.id === next.id))]);
      page.current = result.number;
      setHasMore(!result.last && result.number + 1 < result.totalPages);
    } catch (failure) {
      if (request === generation.current) setReadError(failure instanceof Error ? failure.message : 'Unable to load more stays.');
    } finally { if (request === generation.current) { morePending.current = false; setLoadingMore(false); } }
  };
  const change = async (stay: ApiAccommodation, restore: boolean) => {
    if (mutation.current) return;
    mutation.current = true; setActionBusy(true); setActionError('');
    try {
      if (restore) await addFavorite(stay.id);
      else await removeFavorite(stay.id);
      if (!active.current) return;
      setLastRemoved(restore ? null : stay);
      setSaved((items) => restore ? [stay, ...items.filter((old) => old.id !== stay.id)] : items.filter((old) => old.id !== stay.id));
      // Both writes change the offsets on subsequent pages. Restart at page one.
      await reload();
    } catch (failure) {
      if (active.current) setActionError(failure instanceof Error ? failure.message : 'Unable to update this saved stay.');
    } finally { mutation.current = false; if (active.current) setActionBusy(false); }
  };

  return <WishlistLayout stays={saved.map(liveCardData)} disabled={actionBusy || loading || loadingMore}
    onOpen={(id) => {
      setTrip((old) => ({ ...old, accommodationId: id, roomId: '' }));
      router.push(catalogDetailRoute({ id }, trip) as never);
    }}
    onRemove={(id) => { const stay = saved.find((item) => item.id === id); if (stay) void change(stay, false); }}
    undo={lastRemoved ? () => void change(lastRemoved, true) : undefined}
    refresh={() => { if (!mutation.current) void reload(); }} refreshing={loading && saved.length > 0}
    header={<>{!!actionError && <LiveMessage text={actionError} />}{!!readError && <View>
      <LiveMessage text={readError} /><Button title="Retry wishlist" onPress={() => void reload()} /></View>}</>}
    empty={loading ? <LiveMessage loading text="Loading saved stays…" /> : readError ? <View /> : undefined}
    footer={hasMore && !loading && !readError ? <Button title="Load more saved stays" loading={loadingMore} disabled={actionBusy} onPress={() => void more()} /> : undefined} />;
}
