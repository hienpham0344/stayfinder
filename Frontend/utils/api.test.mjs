import assert from 'node:assert/strict';
import { apiRequest, ApiError, pageQuery, listQuery, favoriteCheckQuery } from '../services/api.ts';

let sent;
const transport = async (url, init) => {
  sent = { url, ...init };
  return new Response(JSON.stringify({ code: 'SUCCESS', message: 'Success', result: { id: 'booking-1' } }), {
    status: 200, headers: { 'Content-Type': 'application/json' },
  });
};
const booking = await apiRequest('/api/bookings', {
  method: 'POST', token: 'test-token', body: { roomId: 'room-1' },
}, 'http://localhost:8080', transport);
assert.deepEqual(booking, { id: 'booking-1' });
assert.equal(sent.url, 'http://localhost:8080/api/bookings');
assert.equal(sent.headers.Authorization, 'Bearer test-token');
assert.equal(sent.headers['Content-Type'], 'application/json');
assert.deepEqual(JSON.parse(sent.body), { roomId: 'room-1' });

await assert.rejects(apiRequest('/api/bookings', {}, 'http://localhost:8080', async () =>
  new Response(JSON.stringify({ code: 'UNAUTHORIZED', message: 'Authentication is required' }), { status: 401 })),
  (error) => error instanceof ApiError && error.status === 401 && error.code === 'UNAUTHORIZED');
await assert.rejects(apiRequest('/api/bookings', {}, 'http://localhost:8080', async () => {
  throw new Error('socket closed');
}), (error) => error instanceof ApiError && error.status === 0);
await assert.rejects(apiRequest('/api/bookings', {}, '', transport), /EXPO_PUBLIC_API_BASE_URL/);

const filters = new URLSearchParams(pageQuery(2, { q: 'Hà Nội & biển', guests: 4, minPrice: 0, featureIds: ['pool', 'wifi'] }));
assert.equal(filters.get('page'), '2');
assert.equal(filters.get('size'), '20');
assert.equal(filters.get('q'), 'Hà Nội & biển');
assert.equal(filters.get('minPrice'), '0');
assert.equal(filters.get('featureIds'), 'pool,wifi');
assert.equal(filters.get('guests'), '4');

const lq = new URLSearchParams(listQuery({ page: 1, size: 5, sort: 'price,asc', checkIn: '2026-01-01', guests: 2 }));
assert.deepEqual([lq.get('page'), lq.get('size'), lq.get('sort'), lq.get('checkIn'), lq.get('guests')], ['1', '5', 'price,asc', '2026-01-01', '2']);
assert.equal(new URLSearchParams(listQuery()).get('size'), '20');
assert.equal(favoriteCheckQuery(['a', 'b']), 'accommodationIds=a&accommodationIds=b');

process.env.EXPO_PUBLIC_API_BASE_URL = 'http://localhost:8080';
const { fetchAllPages, stayApi } = await import('../services/api.ts?live');
assert.deepEqual(await stayApi.checkFavorites([], 't'), []);
const urls = [];
const realFetch = globalThis.fetch;
const pageBody = (content, number, last) => ({ content, number, totalPages: 3, totalElements: 5, size: 2, first: number === 0, last });
globalThis.fetch = async (url) => {
  urls.push(String(url));
  const u = String(url);
  const result = u.includes('/rewards/vouchers') ? pageBody(['v' + u.match(/page=(\d+)/)[1]], Number(u.match(/page=(\d+)/)[1]), u.includes('page=2'))
    : u.includes('/review') ? null : u.includes('/favorites/check') ? ['a'] : { id: 'x' };
  return new Response(JSON.stringify({ code: 'SUCCESS', message: 'ok', result }), { status: 200 });
};
try {
  assert.deepEqual(await fetchAllPages((p) => stayApi.rewardVouchers('t', p)), ['v0', 'v1', 'v2']);
  assert.equal(await stayApi.getBookingReview('b1', 't'), null);
  assert.deepEqual(await stayApi.checkFavorites(['a', 'b'], 't'), ['a']);
  await stayApi.getRoom('acc 1', 'r1'); await stayApi.getPendingBookingPayment('b1', 't');
  assert.ok(urls.some((u) => u.endsWith('/api/accommodations/acc%201/rooms/r1')));
  assert.ok(urls.some((u) => u.endsWith('/api/bookings/b1/payments/pending')));
  assert.ok(urls.some((u) => u.endsWith('/api/favorites/check?accommodationIds=a&accommodationIds=b')));
} finally { globalThis.fetch = realFetch; }
