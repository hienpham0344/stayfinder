import { useCallback, useEffect, useState } from 'react';
import type { ApiPage } from '../../services/api';

type Load<T> = (token: string) => Promise<T>;
type Result<T> = { token: string; load: Load<T>; revision: number; data?: T; error?: string };

export function sessionResourceView<T>(result: Result<T> | null, token: string | null, load: Load<T>, revision: number) {
  const current = result && result.token === token && result.load === load ? result : null;
  const pending = Boolean(token) && current?.revision !== revision;
  const data = current?.data;
  const error = pending ? undefined : current?.error;
  return { data, error, loading: pending && data === undefined, refreshing: pending && data !== undefined };
}

export function sessionResourceFailure<T>(previous: Result<T> | null, token: string, load: Load<T>, revision: number, failure: unknown): Result<T> {
  const status = failure instanceof Error && 'status' in failure ? failure.status : undefined;
  const retryable = status === 0 || status === 408 || status === 429 || (typeof status === 'number' && status >= 500 && status < 600);
  return {
    token, revision, load,
    data: retryable ? sessionResourceView(previous, token, load, revision).data : undefined,
    error: failure instanceof Error ? failure.message : 'Không thể tải dữ liệu.',
  };
}

export function useSessionResource<T>(token: string | null, load: Load<T>) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result<T> | null>(null);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!token) {
      setResult(null);
      return;
    }
    let active = true;
    void load(token).then((data) => {
      if (active) setResult({ token, revision, load, data });
    }).catch((failure: unknown) => {
      if (active) setResult((previous) => sessionResourceFailure(previous, token, load, revision, failure));
    });
    return () => { active = false; };
  }, [token, revision, load]);

  return { ...sessionResourceView(result, token, load, revision), refresh };
}

export function useSessionPage<T>(
  token: string | null,
  page: number,
  load: (token: string, page: number) => Promise<ApiPage<T>>,
  setPage: (page: number) => void,
) {
  const loadPage = useCallback((session: string) => load(session, page), [load, page]);
  const resource = useSessionResource(token, loadPage);
  const totalPages = resource.data?.totalPages;
  useEffect(() => {
    if (totalPages === undefined) return;
    const lastPage = Math.max(0, totalPages - 1);
    if (page > lastPage) setPage(lastPage);
  }, [page, totalPages, setPage]);
  return resource;
}
