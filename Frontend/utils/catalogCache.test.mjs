import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogKey, createCatalogCache } from '../state/catalogCache.ts';

function fixture() {
  const calls = [];
  const cache = createCatalogCache((page, filters) => new Promise((resolve, reject) => {
    calls.push({ page, filters, resolve, reject });
  }), () => {});
  return { cache, calls, snapshot: (query) => cache.get(catalogKey(query)) };
}
const page = (ids, number = 0, totalPages = 2, totalElements = ids.length) => ({
  content: ids.map((id) => ({ id })), number, totalPages, totalElements,
});
const beach = { q: 'beach' };
const city = { q: 'city' };

test('slow requests remain isolated by query when results arrive out of order', async () => {
  const { cache, calls, snapshot } = fixture();
  const first = cache.request(beach, 'refresh');
  const second = cache.request(city, 'refresh');
  assert.equal(snapshot(beach).pending, 'refresh');
  assert.equal(snapshot(city).page, -1);
  calls[1].resolve(page(['hotel']));
  await second;
  calls[0].resolve(page(['cabin']));
  await first;
  assert.deepEqual(snapshot(city).items, [{ id: 'hotel' }]);
  assert.deepEqual(snapshot(beach).items, [{ id: 'cabin' }]);
  assert.equal(catalogKey({ featureIds: ['a', 'b'] }), catalogKey({ featureIds: ['b', 'a'] }));
  assert.notEqual(catalogKey({ minPrice: 0 }), catalogKey({}));
  assert.equal(catalogKey({ q: 'hue' }), catalogKey({ q: 'hue', sort: 'createdAt', direction: 'desc' }));
  assert.notEqual(catalogKey({ q: 'hue', sort: 'basePrice', direction: 'asc' }), catalogKey({ q: 'hue', sort: 'basePrice', direction: 'desc' }));
  assert.notEqual(catalogKey({ q: 'hue', sort: 'name', direction: 'asc' }), catalogKey({ q: 'hue' }));
});

test('failed refresh keeps cached rows or a previously loaded empty page and retries', async () => {
  for (const ids of [['villa'], []]) {
    const { cache, calls, snapshot } = fixture();
    const initial = cache.request(city, 'refresh');
    calls[0].resolve(page(ids));
    await initial;
    const refresh = cache.request(city, 'refresh');
    await cache.request(city, 'refresh');
    assert.equal(calls.length, 2);
    assert.equal(snapshot(city).page, 0);
    assert.deepEqual(snapshot(city).items, page(ids).content);
    calls[1].reject(new Error('offline'));
    await refresh;
    assert.equal(snapshot(city).error, 'offline');
    assert.deepEqual(snapshot(city).items, page(ids).content);
    const retry = cache.request(city, 'refresh');
    calls[2].resolve(page(['new']));
    await retry;
    assert.deepEqual(snapshot(city).items, [{ id: 'new' }]);
    assert.equal(snapshot(city).error, '');
  }
});

test('failed pagination retries the same page; superseded pages cannot alter refreshed results', async () => {
  const { cache, calls, snapshot } = fixture();
  const initial = cache.request(city, 'refresh');
  calls[0].resolve(page(['first']));
  await initial;
  const next = cache.request(city, 'more');
  await cache.request(city, 'more');
  calls[1].reject(new Error('offline'));
  await next;
  assert.equal(snapshot(city).error, '');
  assert.equal(snapshot(city).moreError, 'offline');
  assert.deepEqual(snapshot(city).items, [{ id: 'first' }]);
  const retry = cache.request(city, 'more');
  assert.equal(calls[2].page, 1);
  const refresh = cache.request(city, 'refresh');
  calls[3].resolve(page(['fresh']));
  await refresh;
  calls[2].resolve(page(['stale'], 1));
  await retry;
  const append = cache.request(city, 'more');
  calls[4].resolve(page(['fresh', 'last'], 1));
  await append;
  assert.deepEqual(snapshot(city).items, [{ id: 'fresh' }, { id: 'last' }]);
  assert.equal(snapshot(city).hasMore, false);
});

test('an initial failure remains retryable without reporting an empty result', async () => {
  const { cache, calls, snapshot } = fixture();
  const first = cache.request(city, 'refresh');
  calls[0].reject(new Error('offline'));
  await first;
  assert.equal(snapshot(city).page, -1);
  assert.equal(snapshot(city).error, 'offline');
  const retry = cache.request(city, 'refresh');
  assert.equal(snapshot(city).error, '');
  calls[1].resolve(page([], 0, 0));
  await retry;
  assert.deepEqual(snapshot(city).items, []);
  assert.equal(snapshot(city).page, 0);
  assert.equal(snapshot(city).hasMore, false);
});

test('refocus preserves loaded pages only while the first-page IDs, order and total remain stable', async () => {
  for (const [changedIds, total] of [[['B', 'A'], 5], [['A', 'D'], 5], [['A', 'B'], 6]]) {
    const { cache, calls, snapshot } = fixture();
    const initial = cache.request(city, 'refresh');
    calls[0].resolve(page(['A', 'B'], 0, 3, 5));
    await initial;
    const more = cache.request(city, 'more');
    calls[1].resolve(page(['C'], 1, 3, 5));
    await more;
    const refresh = cache.request(city, 'refresh');
    calls[2].resolve({ ...page(['A', 'B'], 0, 3, 5), content: [{ id: 'A', name: 'updated' }, { id: 'B' }] });
    await refresh;
    assert.deepEqual(snapshot(city).items, [{ id: 'A', name: 'updated' }, { id: 'B' }, { id: 'C' }]);
    const last = cache.request(city, 'more');
    assert.equal(calls[3].page, 2);
    calls[3].resolve(page(['E'], 2, 3, 5));
    await last;
    const changed = cache.request(city, 'refresh');
    calls[4].resolve(page(changedIds, 0, 3, total));
    await changed;
    assert.deepEqual(snapshot(city).items.map((item) => item.id), changedIds);
    const next = cache.request(city, 'more');
    assert.equal(calls[5].page, 1);
    calls[5].resolve(page(['F'], 1, 3, total));
    await next;
  }
});
