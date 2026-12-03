import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogDetailRoute, catalogQuery, emptyCatalogFilters, validPriceRange } from '../components/search/catalogSelection.ts';
import { pageQuery } from '../services/api.ts';

const trip = { checkIn: '2027-01-04', checkOut: '2027-01-08', guests: 3 };

test('live search sends dates, guests and metadata IDs using the catalog API contract', () => {
  const fields = { typeId: 'type-2', featureIds: ['wifi-1', 'pool-2'], minPrice: '0', maxPrice: '4000000' };
  const params = new URLSearchParams(pageQuery(2, catalogQuery(' Đà Lạt ', trip, fields)));
  assert.deepEqual(Object.fromEntries(params), {
    page: '2', size: '20', checkIn: trip.checkIn, checkOut: trip.checkOut, guests: '3', q: 'Đà Lạt',
    typeId: 'type-2', featureIds: 'wifi-1,pool-2', minPrice: '0', maxPrice: '4000000',
  });
  const empty = new URLSearchParams(pageQuery(0, catalogQuery('', trip, emptyCatalogFilters)));
  for (const optional of ['q', 'typeId', 'featureIds', 'minPrice', 'maxPrice']) assert.equal(empty.has(optional), false);
});

test('live VND bounds permit an open limit and reject invalid or reversed input', () => {
  for (const [minPrice, maxPrice, expected] of [
    ['', '', true], ['0', '', true], ['', '0', true], ['200', '200', true], ['201', '200', false],
    ['-1', '', false], ['1e12', '', false], ['', '12.5', false], ['9007199254740993', '', false],
  ]) assert.equal(validPriceRange({ ...emptyCatalogFilters, minPrice, maxPrice }), expected);
});

test('detail links retain the backend property and matched room for the same trip', () => {
  const id = '6dfcc7ec-40a4-4a81-bbeb-9f39bac5dd0b';
  const matchedRoomId = '11bbc5fd-3126-4450-87e9-da6724f1691f';
  const match = new URL(catalogDetailRoute({ id, matchedRoomId }, trip), 'http://example.test');
  assert.equal(match.pathname, '/room/detail');
  assert.deepEqual(Object.fromEntries(match.searchParams), { id, ...trip, guests: '3', roomId: matchedRoomId });
  const unfiltered = new URL(catalogDetailRoute({ id }, trip), 'http://example.test');
  assert.equal(unfiltered.searchParams.has('roomId'), false);
});
