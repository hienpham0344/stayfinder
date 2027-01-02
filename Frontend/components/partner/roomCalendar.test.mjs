import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarPricing, checkedCalendar, completeCalendar, validCalendarRange } from './roomCalendar.ts';
import { todayInHoChiMinh } from '../../utils/frontendState.ts';

process.env.EXPO_PUBLIC_API_BASE_URL = 'https://stay.example.test';
const { stayApi } = await import('../../services/api.ts');

const range = { from: '2028-01-01', until: '2028-01-02' };

const saturday = { date: range.from, state: 'RESERVED', basePrice: 500000, price: 600000, customPrice: 600000 };
const custom = { mode: 'custom', amount: '850000', weekendsOnly: false };

test('calendar responses must verify every night before enabling edits or reporting success', () => {
  const sunday = { ...saturday, date: range.until, customPrice: null, price: saturday.basePrice };
  const weekend = { ...range, until: '2028-01-03' };
  assert.deepEqual(checkedCalendar([sunday, saturday], weekend), [saturday, sunday]);
  for (const rows of [null, [null], [], [saturday], [saturday, saturday],
    [saturday, { ...sunday, state: 'UNKNOWN' }], [saturday, { ...sunday, price: 1 }],
    [saturday, { ...sunday, customPrice: -5, price: -5 }]]) {
    assert.equal(checkedCalendar(rows, weekend), null);
  }
});

test('only whole VND within bounds can set a price, including on reserved nights', () => {
  for (const amount of ['', ' ', '-1', '0', '1.5', '1e5', '1,000', '1000000001']) {
    const result = calendarPricing([saturday], { ...custom, amount });
    assert.equal(result.price, undefined);
    assert.equal(result.changed, false);
  }
  for (const amount of ['1', '1000000000']) {
    assert.deepEqual(calendarPricing([saturday], { ...custom, amount }), {
      price: Number(amount), count: 1, changed: true,
    });
  }
});

test('weekend reset includes Saturday and Sunday only and distinguishes an explicit base-priced override', () => {
  const sunday = { ...saturday, date: '2028-01-02', price: 500000, customPrice: null };
  const monday = { ...saturday, date: '2028-01-03' };
  const reset = { mode: 'reset', amount: '', weekendsOnly: true };
  assert.deepEqual(calendarPricing([saturday, sunday, monday], reset), { price: null, count: 2, changed: true });
  assert.equal(calendarPricing([sunday, monday], reset).changed, false);
  assert.equal(calendarPricing([monday], { ...custom, weekendsOnly: true }).count, 0);
  assert.equal(calendarPricing([{ ...sunday, customPrice: 500000 }], reset).changed, true);
  assert.equal(calendarPricing([monday], { ...reset, weekendsOnly: false }).changed, true);
});

test('pricing PUT sends the authenticated range, explicit null or amount and weekend flag', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push([new URL(url).pathname, options.method, options.headers.Authorization, JSON.parse(options.body)]);
    return Response.json({ code: 'SUCCESS', result: [saturday] });
  });
  const updates = [{ ...range, price: 600000, weekendsOnly: true }, { ...range, price: null, weekendsOnly: false }];
  for (const update of updates) {
    assert.deepEqual(await stayApi.partnerUpdateRoomCalendarPrices('a/b', update, 'partner'), [saturday]);
  }
  assert.deepEqual(requests, updates.map(update => [
    '/api/partner/rooms/a%2Fb/calendar/prices', 'PUT', 'Bearer partner', update,
  ]));
});

test('Vietnam midnight, strict dates and exclusive 1–62 night bounds', () => {
  const today = todayInHoChiMinh(Date.parse('2027-12-31T17:00:00Z'));
  assert.equal(today, range.from);
  assert.equal(validCalendarRange(range, today), true);
  assert.equal(validCalendarRange({ ...range, from: '2027-12-31' }, today), false);
  assert.equal(validCalendarRange({ ...range, until: '2028-03-03' }, today), true);
  for (const until of ['2028-01-01', '2028-02-30', '2028-1-02', '2028-03-04']) {
    assert.equal(validCalendarRange({ ...range, until }, today), false);
  }
});

test('calendar must cover the requested nights exactly', () => {
  const day = { date: range.from, state: 'RESERVED' };
  assert.equal(completeCalendar([day], range), true);
  assert.equal(completeCalendar([], range), false);
  assert.equal(completeCalendar([{ ...day, date: range.until }], range), false);
  assert.equal(completeCalendar([day, day], { ...range, until: '2028-01-03' }), false);
});

test('calendar GET uses query dates and PUT uses only the body', async t => {
  const requests = [];
  const days = [{ date: range.from, state: 'EXTERNAL' }];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { pathname, search } = new URL(url);
    requests.push([pathname + search, options.method, options.headers.Authorization, options.body && JSON.parse(options.body)]);
    return Response.json({ code: 'SUCCESS', result: days });
  });
  const update = { ...range, state: 'EXTERNAL' };
  assert.deepEqual(await stayApi.partnerRoomCalendar('a/b', range, 'partner'), days);
  assert.deepEqual(await stayApi.partnerUpdateRoomCalendar('a/b', update, 'partner'), days);
  assert.deepEqual(requests, [
    ['/api/partner/rooms/a%2Fb/calendar?from=2028-01-01&until=2028-01-02', 'GET', 'Bearer partner', undefined],
    ['/api/partner/rooms/a%2Fb/calendar', 'PUT', 'Bearer partner', update],
  ]);
});

test('foreign rooms and reservation conflicts preserve HTTP status', async t => {
  t.mock.method(globalThis, 'fetch', async (_, { method }) =>
    Response.json({ code: 'ERROR' }, { status: method === 'GET' ? 404 : 409 }));
  await assert.rejects(stayApi.partnerRoomCalendar('other', range, 'partner'), { status: 404 });
  await assert.rejects(stayApi.partnerUpdateRoomCalendar('room', { ...range, state: 'BLOCKED' }, 'partner'), { status: 409 });
});
