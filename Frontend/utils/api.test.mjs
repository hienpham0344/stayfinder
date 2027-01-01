import assert from 'node:assert/strict';
import { apiRequest, ApiError, onUnauthorizedResponse, pageQuery, listQuery, favoriteCheckQuery } from '../services/api.ts';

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
await assert.rejects(apiRequest('/api/bookings', {}, '', transport), (error) => error instanceof ApiError && error.status === 0 && error.message === 'Chưa thể kết nối dịch vụ. Vui lòng thử lại sau.');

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
const requests = [];
const realFetch = globalThis.fetch;
const pageBody = (content, number, last) => ({ content, number, totalPages: 3, totalElements: 5, size: 2, first: number === 0, last });
globalThis.fetch = async (url, init) => {
  urls.push(String(url));
  requests.push({ path: new URL(url).pathname, method: init.method, body: init.body && JSON.parse(init.body) });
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
  const profile = { fullName: 'Thanh', phone: '' };
  await stayApi.updateProfile('t', profile);
  await stayApi.changePassword('t', 'before', 'after');
  assert.deepEqual(requests.slice(-2), [
    { path: '/api/users/me', method: 'PATCH', body: profile },
    { path: '/api/users/me/password', method: 'PUT', body: { currentPassword: 'before', newPassword: 'after' } },
  ]);
  const draft = { accommodationId: 'stay', roomId: 'room', checkIn: '2027-02-01', checkOut: '2027-02-03',
    quantity: 1, guests: 2, promotionCode: 'PARTNER20', voucherId: 'reward' };
  await stayApi.quoteBooking(draft, 't');
  await stayApi.createBooking(draft, 't');
  assert.deepEqual(requests.slice(-2), [
    { path: '/api/bookings/quote', method: 'POST', body: draft },
    { path: '/api/bookings', method: 'POST', body: draft },
  ], 'Preview and hold submit the same room, dates and both discounts');
  const multi = { ...draft, roomId: undefined, roomIds: ['first', 'second'] };
  await stayApi.quoteBooking(multi, 't');
  await stayApi.createBooking({ ...multi, expectedTotalPrice: 1200000 }, 't');
  assert.deepEqual(requests.at(-2).body.roomIds, multi.roomIds);
  assert.equal('roomId' in requests.at(-2).body, false);
  assert.deepEqual(requests.at(-1).body, { ...requests.at(-2).body, expectedTotalPrice: 1200000 });
  await stayApi.partnerReviews('t', 2, { replied: false, rating: 4, accommodationId: 'stay & 1' });
  const reviewQuery = new URL(urls.at(-1)).searchParams;
  assert.equal(reviewQuery.get('replied'), 'false');
  assert.equal(reviewQuery.get('accommodationId'), 'stay & 1');
  assert.equal(reviewQuery.get('page'), '2');
  await stayApi.replyPartnerReview('review/1', { reply: 'Cảm ơn bạn', version: 3 }, 't');
  assert.deepEqual(requests.at(-1), { path: '/api/partner/reviews/review%2F1/reply', method: 'PUT', body: { reply: 'Cảm ơn bạn', version: 3 } });
  await stayApi.partnerPayments('t', 0, 'booking/1');
  assert.equal(new URL(urls.at(-1)).searchParams.get('bookingId'), 'booking/1');
  await stayApi.setPartnerPromotionActive('promo/1', { active: false, version: 2 }, 't');
  assert.deepEqual(requests.at(-1), { path: '/api/partner/promotions/promo%2F1/status', method: 'POST', body: { active: false, version: 2 } });

  await stayApi.recommendations({ limit: 6, checkIn: '2029-06-01', checkOut: '2029-06-03', guests: 2 }, 't');
  const recUrl = new URL(urls.at(-1));
  assert.equal(recUrl.pathname, '/api/recommendations');
  assert.equal(recUrl.searchParams.get('limit'), '6');
  assert.equal(recUrl.searchParams.get('checkIn'), '2029-06-01');
  assert.equal(recUrl.searchParams.get('guests'), '2');

  await stayApi.accommodationsPage(0, { q: 'Hội An', sort: 'basePrice', direction: 'asc' });
  const accParams = new URL(urls.at(-1)).searchParams;
  assert.equal(accParams.get('sort'), 'basePrice');
  assert.equal(accParams.get('direction'), 'asc');

  await stayApi.adminBookings('t', 1, 'CONFIRMED', 'user-1');
  const adminBookingsUrl = new URL(urls.at(-1));
  assert.equal(adminBookingsUrl.pathname, '/api/admin/bookings');
  assert.equal(adminBookingsUrl.searchParams.get('page'), '1');
  assert.equal(adminBookingsUrl.searchParams.get('status'), 'CONFIRMED');
  assert.equal(adminBookingsUrl.searchParams.get('userId'), 'user-1');

  await stayApi.adminPayments('t', 0, 'SUCCESS', 'bk-1');
  const adminPaymentsUrl = new URL(urls.at(-1));
  assert.equal(adminPaymentsUrl.pathname, '/api/admin/payments');
  assert.equal(adminPaymentsUrl.searchParams.get('status'), 'SUCCESS');
  assert.equal(adminPaymentsUrl.searchParams.get('bookingId'), 'bk-1');
} finally { globalThis.fetch = realFetch; }

const expiredEvents = [];
const unsubscribe = onUnauthorizedResponse((expiredToken, path) => {
  expiredEvents.push({ expiredToken, path });
});
try {
  await assert.rejects(apiRequest('/api/bookings', { token: 'expired-jwt' }, 'http://localhost:8080', async () =>
    new Response(JSON.stringify({ code: 'UNAUTHORIZED', message: 'Expired' }), { status: 401 })),
    (error) => error instanceof ApiError && error.status === 401);
  assert.deepEqual(expiredEvents, [{ expiredToken: 'expired-jwt', path: '/api/bookings' }]);

  await assert.rejects(apiRequest('/api/auth/login', { method: 'POST', body: { email: 'a@b.c', password: 'bad' } }, 'http://localhost:8080', async () =>
    new Response(JSON.stringify({ code: 'UNAUTHORIZED', message: 'Bad credentials' }), { status: 401 })),
    (error) => error instanceof ApiError && error.status === 401);
  await assert.rejects(apiRequest('/api/admin/users', { token: 'customer-jwt' }, 'http://localhost:8080', async () =>
    new Response(JSON.stringify({ code: 'FORBIDDEN', message: 'Forbidden' }), { status: 403 })),
    (error) => error instanceof ApiError && error.status === 403);
  await assert.rejects(apiRequest('/api/auth/logout', { method: 'POST', token: 'expired-jwt' }, 'http://localhost:8080', async () =>
    new Response(JSON.stringify({ code: 'UNAUTHORIZED', message: 'Expired' }), { status: 401 })),
    (error) => error instanceof ApiError && error.status === 401);
  assert.equal(expiredEvents.length, 1);
} finally {
  unsubscribe();
}
