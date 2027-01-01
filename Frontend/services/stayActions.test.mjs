import assert from 'node:assert/strict';
import test from 'node:test';

process.env.EXPO_PUBLIC_API_BASE_URL = 'https://stay.example.test';
const { stayActions, stayEvents } = await import('./stayActions.ts');

test('guest sends quoted amount and only selected units, partner sends incident reason', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push([new URL(url).pathname, options.method, options.headers.Authorization, options.body && JSON.parse(options.body)]);
    return Response.json({ code: 'SUCCESS', result: { changing: false, rooms: [] } });
  });
  const guest = stayActions('a/b', 'guest');
  await guest.quote();
  await guest.cancel(['room1'], 90000);
  await stayActions('a/b', 'partner').act('room2', 'INCIDENT', 'Leak');
  assert.deepEqual(requests, [
    ['/api/bookings/a%2Fb/cancel-quote', 'GET', 'Bearer guest', undefined],
    ['/api/bookings/a%2Fb/cancel-rooms', 'POST', 'Bearer guest', { detailIds: ['room1'], refundAmount: 90000 }],
    ['/api/partner/bookings/a%2Fb/stay', 'POST', 'Bearer partner', { detailId: 'room2', action: 'INCIDENT', note: 'Leak' }],
  ]);
});

test('guest and admin notifications use separate feeds and surface network errors', async t => {
  const paths = [];
  t.mock.method(globalThis, 'fetch', async url => {
    paths.push(new URL(url).pathname + new URL(url).search);
    throw new Error('offline');
  });
  await assert.rejects(stayEvents('guest', false, 0));
  await assert.rejects(stayEvents('admin', true, 2));
  assert.deepEqual(paths, ['/api/bookings/stay-events?page=0', '/api/admin/stay-events?page=2']);
});
