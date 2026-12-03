import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import type { ApiPage } from '../../services/api';

type Result<T> = { key: string; items: T[]; total: number; more: boolean; loading: boolean; error: string };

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
      setResult((prior) => prior?.key === key && cursor > 0
        ? { ...prior, error: '', loading: true }
        : { key, items: [], total: 0, error: '', loading: true, more: false });
      try {
        // A price-filtered search can match a room beyond the first availability page.
        let page: ApiPage<T>;
        do {
          page = await load(cursor);
          if (!current) return;
          page.content.forEach((item) => items.set(item.id, item));
          cursor++;
          more = !page.last && cursor < page.totalPages;
        } while (preferredId && !items.has(preferredId) && more);
        setResult({ key, items: [...items.values()], total: page.totalElements, more, loading: false, error: '' });
      } catch (failure) {
        if (current) setResult((prior) => ({
          key, items: [...items.values()], total: prior?.total ?? 0, more, loading: false,
          error: failure instanceof Error ? failure.message : 'Không tải được dữ liệu.',
        }));
      } finally { busy = false; }
    };
    nextPage.current = () => { void request(); };
    void request();
    return () => { current = false; nextPage.current = () => {}; };
  }, [load, key, preferredId]));
  const data = key && result?.key === key ? result : null;
  return {
    items: data?.items ?? [], total: data?.total ?? 0, loading: data?.loading ?? Boolean(key),
    error: data?.error ?? '', more: data?.more ?? false, loadMore: () => nextPage.current(),
  };
}
