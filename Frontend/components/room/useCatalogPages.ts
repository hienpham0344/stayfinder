import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { accessDenied, type ApiPage } from '../../services/api';

type Result<T> = { key: string; items: T[]; total: number; more: boolean; loading: boolean; verified: boolean; error: string };

export function useCatalogPages<T extends { id: string }>(
  key: string, load: (page: number) => Promise<ApiPage<T>>, preferredId?: string,
) {
  const [result, setResult] = useState<Result<T> | null>(null);
  const nextPage = useRef<() => void>(() => {});
  useFocusEffect(useCallback(() => {
    let current = true;
    let busy = false;
    let cursor = 0;
    let more = true;
    const items = new Map<string, T>();
    const request = async () => {
      if (!key || busy || !more) return;
      busy = true;
      const firstPage = cursor === 0;
      setResult((prior) => prior?.key === key
        ? { ...prior, error: '', loading: true, verified: !firstPage && prior.verified }
        : { key, items: [], total: 0, error: '', loading: true, verified: false, more: false });
      try {
        // A price-filtered search can match a room beyond the first availability page.
        let searching: boolean;
        do {
          const page = await load(cursor);
          if (!current) return;
          page.content.forEach((item) => items.set(item.id, item));
          cursor++;
          more = !page.last && cursor < page.totalPages;
          searching = Boolean(preferredId && !items.has(preferredId) && more);
          setResult({ key, items: [...items.values()], total: page.totalElements, more, loading: searching, verified: true, error: '' });
        } while (searching);
      } catch (failure) {
        if (!current) return;
        const denied = accessDenied(failure);
        if (denied) { cursor = 0; items.clear(); }
        setResult((prior) => {
          const retained = !denied && prior?.key === key ? prior : null;
          return { key, items: retained?.items ?? [], total: retained?.total ?? 0, more, loading: false,
            verified: cursor > 0, error: failure instanceof Error ? failure.message : 'Không tải được dữ liệu.' };
        });
      } finally { busy = false; }
    };
    nextPage.current = () => { void request(); };
    void request();
    return () => { current = false; nextPage.current = () => {}; };
  }, [load, key, preferredId]));
  const data = key && result?.key === key ? result : null;
  return {
    items: data?.items ?? [], total: data?.total ?? 0, loading: data?.loading ?? Boolean(key),
    verified: data?.verified ?? false, error: data?.error ?? '', more: data?.more ?? false, loadMore: () => nextPage.current(),
  };
}
