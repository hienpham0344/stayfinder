import assert from 'node:assert/strict';
import test from 'node:test';

process.env.EXPO_PUBLIC_API_BASE_URL = 'https://stay.example.test';
const { stayApi, suspensionRequest } = await import('../../services/api.ts');

const accommodation = { id: 'source', name: 'A', status: 'ACTIVE', version: 7 };
const replacement = { id: 'destination', status: 'ACTIVE' };
const impact = {
  accommodation, impactKey: 'opaque+/==', futureBookings: [],
  affectedDetailCount: 0, affectedSubtotal: 0, affectedNetAmount: 0,
};
const success = result => Response.json({ code: 'SUCCESS', result });

test('only active sources and a reviewed impact with a reason can proceed', () => {
  for (const status of ['PENDING', 'INACTIVE']) {
    assert.equal(suspensionRequest({ ...impact, accommodation: { ...accommodation, status } }, 'KEEP', 'test'), null);
  }
  for (const reason of ['   ', 'x'.repeat(1001)]) {
    assert.equal(suspensionRequest(impact, 'KEEP', reason), null);
  }
  for (const decision of ['KEEP', 'CANCEL']) {
    assert.deepEqual(suspensionRequest(impact, decision, '  test ', replacement), {
      decision, reason: 'test', expectedVersion: 7, impactKey: impact.impactKey,
    });
  }
});

test('transfer requires a distinct active destination', () => {
  for (const target of [undefined, accommodation, { ...replacement, status: 'PENDING' }, { ...replacement, status: 'INACTIVE' }]) {
    assert.equal(suspensionRequest(impact, 'TRANSFER', 'test', target), null);
  }
});

test('invalid previews fail closed and can be retried', async t => {
  let preview;
  t.mock.method(globalThis, 'fetch', async () => success(preview));
  for (preview of [
    ...[undefined, ' ', 42].map(impactKey => ({ ...impact, impactKey })),
    ...[{ status: 'PENDING' }, { id: 'other' }, { version: -1 }].map(change =>
      ({ ...impact, accommodation: { ...accommodation, ...change } })),
  ]) {
    await assert.rejects(stayApi.adminAccommodationSuspensionImpact('source', 'token'), /xác minh/);
  }
  preview = impact;
  assert.deepEqual(await stayApi.adminAccommodationSuspensionImpact('source', 'token'), impact);
});

test('paged active list and suspension round trip send the reviewed key and version without price adjustments', async t => {
  const calls = [];
  const result = {
    decision: 'TRANSFER', accommodationId: 'source', status: 'INACTIVE',
    affectedDetailCount: 1, affectedSubtotal: 100, affectedNetAmount: 90,
  };
  const responses = [{ content: [replacement], totalPages: 3 }, impact, result];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    return success(responses.shift());
  });
  const page = await stayApi.adminAccommodations('token', 2, 'ACTIVE');
  const preview = await stayApi.adminAccommodationSuspensionImpact('source', 'token');
  const request = suspensionRequest(preview, 'TRANSFER', 'test', page.content[0]);
  assert.deepEqual(await stayApi.adminAccommodationSuspension('source', request, 'token'), result);
  assert.deepEqual(calls.map(({url, options}) => [options.method, url, options.headers.Authorization]), [
    ['GET', 'https://stay.example.test/api/admin/accommodations?page=2&size=20&status=ACTIVE', 'Bearer token'],
    ['GET', 'https://stay.example.test/api/admin/accommodations/source/suspension-impact', 'Bearer token'],
    ['PUT', 'https://stay.example.test/api/admin/accommodations/source/suspension', 'Bearer token'],
  ]);
  assert.deepEqual(JSON.parse(calls[2].options.body), {
    decision: 'TRANSFER', replacementAccommodationId: 'destination',
    impactKey: 'opaque+/==', expectedVersion: 7, reason: 'test',
  });
});
