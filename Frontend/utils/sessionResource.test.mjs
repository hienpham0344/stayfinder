import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../services/api.ts';
import { sessionResourceFailure, sessionResourceView } from '../components/dashboard/useSessionResource.ts';

const loadPage = async () => [];
const rows = [{ id: 1 }];
const result = { token: 'user-a', load: loadPage, revision: 1, data: rows };

test('initial load, refresh and empty success have distinct states', () => {
  assert.deepEqual(sessionResourceView(null, 'user-a', loadPage, 1), {
    data: undefined, error: undefined, loading: true, refreshing: false,
  });
  assert.deepEqual(sessionResourceView(result, 'user-a', loadPage, 2), {
    data: rows, error: undefined, loading: false, refreshing: true,
  });
  const empty = sessionResourceView({ ...result, data: [] }, 'user-a', loadPage, 1);
  assert.deepEqual(empty, { data: [], error: undefined, loading: false, refreshing: false });
});

test('retained rows and errors belong only to the session and query that loaded them', () => {
  const failed = { ...result, error: 'offline' };
  assert.deepEqual(sessionResourceView(failed, 'user-a', loadPage, 1), {
    data: rows, error: 'offline', loading: false, refreshing: false,
  });
  assert.equal(sessionResourceView(failed, 'user-a', loadPage, 2).error, undefined);
  for (const [token, load] of [['user-b', loadPage], ['user-a', async () => []], [null, loadPage]]) {
    assert.deepEqual(sessionResourceView(failed, token, load, 1), {
      data: undefined, error: undefined, loading: token !== null, refreshing: false,
    });
  }
});

test('refresh clears private rows after definitive failures and keeps them on transient failures', () => {
  for (const status of [400, 401, 403, 404]) {
    const failure = sessionResourceFailure(result, 'user-a', loadPage, 2, new ApiError('refresh failed', status));
    assert.equal(failure.data, undefined);
    assert.equal(failure.error, 'refresh failed');
  }
  for (const status of [0, 408, 429, 500, 503]) {
    const failure = new ApiError('temporarily offline', status);
    assert.equal(sessionResourceFailure(result, 'user-a', loadPage, 2, failure).data, rows);
    assert.equal(sessionResourceFailure(result, 'user-b', loadPage, 2, failure).data, undefined);
  }
});
