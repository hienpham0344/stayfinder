import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canOpenExternalOfferUrl,
  demoComparisonRoomIds,
  fetchMockRoomComparison,
  parseVndAmount,
} from '../services/roomPriceComparison.ts';

const search = {
  roomId: demoComparisonRoomIds['azure-deluxe'], checkIn: '2027-01-10', checkOut: '2027-01-12',
  adults: 2, rooms: 1, currency: 'VND',
};

test('StayFinder comparison keeps the exact total despite rounded nightly prices', async () => {
  const room = { id: search.roomId, price: 500001, stayTotal: 1000001, capacity: 2 };
  const response = await fetchMockRoomComparison(search, 'bothAvailable', undefined, room);
  assert.equal(response.result.sources.STAYFINDER.offers[0].totalStayPrice, room.stayTotal);
});

test('both providers quote deterministic market variance where StayFinder and OTAs each win across dates, and numerical bestValue is honest', async () => {
  assert.equal(search.roomId, '7bc99018-65e4-4b22-aad6-ca067f209749');
  const response = await fetchMockRoomComparison(search, 'bothAvailable');
  const { dataMode, sources } = response.result;
  assert.equal(response.code, 'SUCCESS');
  assert.equal(dataMode, 'MOCK');
  assert.deepEqual(response.result.search, search);
  for (const provider of ['BOOKING_COM', 'AGODA']) {
    const source = sources[provider];
    assert.equal(source.status, 'AVAILABLE');
    assert.equal(source.offers.length, 1);
    const [offer] = source.offers;
    assert.ok(Number.isSafeInteger(offer.totalStayPrice) && offer.totalStayPrice > 1_500_000 && offer.totalStayPrice < 2_800_000);
    assert.equal(offer.mealPlan, 'ROOM_ONLY');
    assert.ok(Number.isFinite(Date.parse(offer.quotedAt)));
    assert.ok(new URL(offer.bookingUrl).hostname.endsWith('.example'));
  }
  const allOffers = [sources.STAYFINDER.offers[0], sources.BOOKING_COM.offers[0], sources.AGODA.offers[0]];
  const minTotal = Math.min(...allOffers.map((o) => o.totalStayPrice));
  for (const offer of allOffers) {
    assert.equal(offer.bestValue, offer.totalStayPrice <= minTotal, 'bestValue must match pure numerical minimum');
  }
});

test('Agoda timeout preserves the deterministic Booking.com quote and a new request can return both', async () => {
  const query = { ...search, checkOut: '2027-01-13' };
  const partial = await fetchMockRoomComparison(query, 'agodaTimeout');
  assert.deepEqual(partial.result.search, query);
  assert.deepEqual(partial.result.sources.AGODA, { status: 'TIMEOUT', offers: [] });
  const bookingPrice = partial.result.sources.BOOKING_COM.offers[0].totalStayPrice;
  assert.ok(bookingPrice > 2_000_000);
  const recovered = await fetchMockRoomComparison(query, 'bothAvailable');
  assert.equal(recovered.result.sources.BOOKING_COM.offers[0].totalStayPrice, bookingPrice);
  assert.ok(recovered.result.sources.AGODA.offers[0].totalStayPrice > 2_000_000);
  assert.equal(partial.result.sources.AGODA.status, 'TIMEOUT');
});

test('an unknown room gets a 404 and rooms without external IDs have no fixture mapping', async () => {
  assert.equal(demoComparisonRoomIds['azure-suite'], undefined);
  const unknown = { ...search, roomId: '00000000-1111-4222-8333-444444444444' };
  await assert.rejects(fetchMockRoomComparison(unknown, 'bothAvailable'), { status: 404, code: 'RESOURCE_NOT_FOUND' });
});

test('a request is asynchronous and guests above capacity have no comparable rate', async () => {
  const request = { ...search, adults: 4 };
  const response = fetchMockRoomComparison(request, 'bothAvailable');
  request.adults = 2;
  assert.equal(await Promise.race([response, Promise.resolve('pending')]), 'pending');
  const { result } = await response;
  assert.equal(result.search.adults, 4);
  for (const source of Object.values(result.sources)) {
    assert.deepEqual(source, { status: 'NO_COMPARABLE_RATE', offers: [] });
  }
});

test('invalid dates, room ID, currency, party and number of rooms fail validation', async () => {
  for (const changes of [
    { checkIn: '2027-02-30', checkOut: '2027-03-05' }, { checkIn: '10-01-2027' },
    { checkOut: search.checkIn }, { checkOut: '2027-01-09' }, { adults: 0 }, { adults: 1.5 },
    { rooms: 2 }, { currency: 'USD' }, { roomId: 'azure-deluxe' },
  ]) {
    await assert.rejects(fetchMockRoomComparison({ ...search, ...changes }, 'bothAvailable'), {
      status: 400, code: 'VALIDATION_ERROR',
    });
  }
});

let configIndex = 0;
async function loadComparisonService(priceBase, sharedBase) {
  const originalPrice = process.env.EXPO_PUBLIC_PRICE_API_BASE_URL;
  const originalShared = process.env.EXPO_PUBLIC_API_BASE_URL;
  try {
    process.env.EXPO_PUBLIC_PRICE_API_BASE_URL = priceBase;
    process.env.EXPO_PUBLIC_API_BASE_URL = sharedBase;
    return await import(`../services/roomPriceComparison.ts?http-test=${++configIndex}`);
  } finally {
    if (originalPrice === undefined) delete process.env.EXPO_PUBLIC_PRICE_API_BASE_URL;
    else process.env.EXPO_PUBLIC_PRICE_API_BASE_URL = originalPrice;
    if (originalShared === undefined) delete process.env.EXPO_PUBLIC_API_BASE_URL;
    else process.env.EXPO_PUBLIC_API_BASE_URL = originalShared;
  }
}

function serverBody(mode = 'LIVE') {
  return {
    code: 'SUCCESS',
    message: 'Success',
    result: {
      search: { ...search }, dataMode: mode,
      sources: {
        BOOKING_COM: {
          status: 'AVAILABLE', offers: [{
            totalStayPrice: 2_735_000, mealPlan: 'BREAKFAST_INCLUDED', cancellationPolicy: 'Không hoàn tiền',
            quotedAt: '2027-01-05T15:00:01+07:00', bookingUrl: 'https://booking.example/room/210',
          }],
        },
        AGODA: { status: 'TIMEOUT', offers: [] },
      },
    },
  };
}

test('public GET prefers the price server, falls back to the shared base, and accepts server MOCK or LIVE', async (t) => {
  let body;
  const transport = t.mock.method(globalThis, 'fetch', async () => Response.json(body));
  for (const [dedicated, expectedBase, mode] of [
    ['  https://prices.example/service/ ', 'https://prices.example/service', 'MOCK'],
    [' ', 'http://shared.example', 'LIVE'],
  ]) {
    const service = await loadComparisonService(dedicated, 'http://shared.example/');
    const controller = new AbortController();
    body = serverBody(mode);
    assert.equal(service.comparisonUsesHttp, true);
    assert.deepEqual(await service.fetchRoomComparison(search, 'bothAvailable', controller.signal), body);
    const [url, init] = transport.mock.calls.at(-1).arguments;
    assert.equal(url, `${expectedBase}/api/rooms/${search.roomId}/offers?checkIn=2027-01-10&checkOut=2027-01-12&adults=2&rooms=1&currency=VND`);
    assert.equal(init.method, 'GET');
    assert.equal(init.credentials, 'omit');
    assert.deepEqual(init.headers, { Accept: 'application/json' });
    assert.equal(init.signal, controller.signal);
  }
});

test('Spring live rooms use the backend aggregator and map StayFinder, Booking and Agoda quotes', async (t) => {
  const service = await loadComparisonService(' ', 'http://shared.example/');
  const liveSearch = { ...search, accommodationId: '11111111-1111-4111-8111-111111111111' };
  const transport = t.mock.method(globalThis, 'fetch', async () => Response.json({
    code: 'SUCCESS', message: 'Success', result: {
      accommodationId: liveSearch.accommodationId.toUpperCase(), roomId: liveSearch.roomId.toUpperCase(),
      accommodationName: 'Villa Azure', roomName: 'Deluxe Ocean View',
      checkIn: liveSearch.checkIn, checkOut: liveSearch.checkOut,
      rooms: liveSearch.rooms, guests: liveSearch.adults, nights: 2,
      quotes: [
        { provider: 'STAYFINDER', status: 'AVAILABLE', pricePerNight: '1000000.00', taxesAndFees: '0.00',
          totalPrice: '2000000.00', refundable: true, bestValue: true, bookingUrl: null,
          message: 'Đặt trực tiếp với StayFinder' },
        { provider: 'BOOKING', status: 'AVAILABLE', totalPrice: 2_195_000.00, refundable: true, bestValue: false,
          bookingUrl: 'https://www.booking.com/hotel/vn/villa-azure.html' },
        { provider: 'AGODA', status: 'AVAILABLE', totalPrice: '2143000.00', refundable: false, bestValue: false,
          bookingUrl: 'https://mock.agoda.local/quote' },
      ],
    },
  }));

  const response = await service.fetchRoomComparison(liveSearch, 'bothAvailable');
  assert.equal(response.result.dataMode, 'LIVE');
  assert.equal(response.result.sources.STAYFINDER.status, 'AVAILABLE');
  assert.equal(response.result.sources.STAYFINDER.offers[0].totalStayPrice, 2_000_000);
  assert.equal(response.result.sources.STAYFINDER.offers[0].bestValue, true);
  assert.equal(response.result.sources.STAYFINDER.offers[0].bookingUrl, '');
  assert.equal(response.result.sources.BOOKING_COM.offers[0].totalStayPrice, 2_195_000);
  assert.equal(response.result.sources.AGODA.offers[0].totalStayPrice, 2_143_000);
  assert.equal(response.result.sources.AGODA.offers[0].cancellationPolicy, 'Không hoàn tiền');
  assert.equal(service.canOpenExternalOfferUrl(response.result.sources.BOOKING_COM.offers[0].bookingUrl, response.result.dataMode), true);
  assert.equal(service.canOpenExternalOfferUrl(response.result.sources.AGODA.offers[0].bookingUrl, response.result.dataMode), false);
  assert.equal(service.canOpenExternalOfferUrl(response.result.sources.STAYFINDER.offers[0].bookingUrl, response.result.dataMode), false);
  const [url] = transport.mock.calls[0].arguments;
  assert.equal(url, `http://shared.example/api/accommodations/${liveSearch.accommodationId}/price-comparison?checkIn=2027-01-10&checkOut=2027-01-12&rooms=1&roomId=${liveSearch.roomId}&guests=2`);
});

test('Spring aggregator isolates per-provider TIMEOUT, PROVIDER_ERROR, UNAVAILABLE and bad numbers without failing the modal', async (t) => {
  const service = await loadComparisonService(' ', 'http://shared.example/');
  const liveSearch = { ...search, accommodationId: '11111111-1111-4111-8111-111111111111' };
  const transport = t.mock.method(globalThis, 'fetch', async () => Response.json({
    code: 'SUCCESS', message: 'Success', result: {
      accommodationId: liveSearch.accommodationId, roomId: liveSearch.roomId,
      checkIn: liveSearch.checkIn, checkOut: liveSearch.checkOut,
      rooms: 1, guests: 2, nights: 2,
      quotes: [
        { provider: 'STAYFINDER', status: 'AVAILABLE', totalPrice: '1800000.00', refundable: true, bestValue: true, bookingUrl: null },
        { provider: 'BOOKING', status: 'UNAVAILABLE', totalPrice: null, refundable: false, bookingUrl: null },
        { provider: 'AGODA', status: 'TIMEOUT', totalPrice: null, refundable: false, bookingUrl: null },
      ],
    },
  }));

  const partial = await service.fetchRoomComparison(liveSearch, 'bothAvailable');
  assert.equal(partial.result.sources.STAYFINDER.status, 'AVAILABLE');
  assert.equal(partial.result.sources.STAYFINDER.offers[0].totalStayPrice, 1_800_000);
  assert.deepEqual(partial.result.sources.BOOKING_COM, { status: 'NO_COMPARABLE_RATE', offers: [] });
  assert.deepEqual(partial.result.sources.AGODA, { status: 'TIMEOUT', offers: [] });

  transport.mock.mockImplementation(async () => Response.json({
    code: 'SUCCESS', message: 'Success', result: {
      accommodationId: liveSearch.accommodationId, roomId: liveSearch.roomId,
      checkIn: liveSearch.checkIn, checkOut: liveSearch.checkOut,
      rooms: 1, guests: 2, nights: 2,
      quotes: [
        { provider: 'STAYFINDER', status: 'AVAILABLE', totalPrice: 1_800_000, refundable: true, bookingUrl: null },
        { provider: 'BOOKING', status: 'PROVIDER_ERROR', totalPrice: null },
        { provider: 'AGODA', status: 'AVAILABLE', totalPrice: '1950000.55', refundable: true },
      ],
    },
  }));

  const isolated = await service.fetchRoomComparison(liveSearch, 'bothAvailable');
  assert.equal(isolated.result.sources.STAYFINDER.offers[0].totalStayPrice, 1_800_000);
  assert.deepEqual(isolated.result.sources.BOOKING_COM, { status: 'PROVIDER_ERROR', offers: [] });
  assert.deepEqual(isolated.result.sources.AGODA, { status: 'PROVIDER_ERROR', offers: [] });
});

test('parseVndAmount and canOpenExternalOfferUrl enforce VND integer-equivalent and non-.local external links', () => {
  assert.equal(parseVndAmount(2_195_000), 2_195_000);
  assert.equal(parseVndAmount(2_195_000.00), 2_195_000);
  assert.equal(parseVndAmount('2195000.00'), 2_195_000);
  assert.equal(parseVndAmount('0.00', true), 0);
  assert.equal(parseVndAmount('0.00', false), null);
  assert.equal(parseVndAmount(12.25), null);
  assert.equal(parseVndAmount('12.25'), null);
  assert.equal(parseVndAmount(-100), null);

  assert.equal(canOpenExternalOfferUrl('https://www.agoda.com/vi-vn/villa-azure/hotel/da-nang-vn.html', 'LIVE'), true);
  assert.equal(canOpenExternalOfferUrl('https://www.agoda.com/vi-vn/villa-azure/hotel/da-nang-vn.html', 'MOCK'), false);
  assert.equal(canOpenExternalOfferUrl('https://mock.agoda.local/quote?id=1', 'LIVE'), false);
  assert.equal(canOpenExternalOfferUrl('https://booking.example/room/1', 'LIVE'), false);
  assert.equal(canOpenExternalOfferUrl('https://localhost:8091/quote', 'LIVE'), false);
  assert.equal(canOpenExternalOfferUrl('http://www.booking.com/hotel/vn/demo.html', 'LIVE'), false);
  assert.equal(canOpenExternalOfferUrl('', 'LIVE'), false);
  assert.equal(canOpenExternalOfferUrl(null, 'LIVE'), false);
});

test('two empty base URLs use the local scenario and allow cancellation without network access', async (t) => {
  const transport = t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected HTTP request'));
  const service = await loadComparisonService('', '  ');
  assert.equal(service.comparisonUsesHttp, false);
  const response = await service.fetchRoomComparison(search, 'agodaTimeout');
  assert.equal(response.result.dataMode, 'MOCK');
  assert.equal(response.result.sources.AGODA.status, 'TIMEOUT');
  const controller = new AbortController();
  const pending = service.fetchRoomComparison(search, 'bothAvailable', controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(transport.mock.callCount(), 0);
});

test('a Spring catalog can use local provider prices for the selected room, dates and capacity', async (t) => {
  const transport = t.mock.method(globalThis, 'fetch', () => assert.fail('mock prices called the server'));
  const service = await loadComparisonService(' mock ', 'http://spring.example');
  assert.equal(service.comparisonUsesHttp, false);
  const room = { id: '21810000-0000-4000-8000-000000000014', price: 800_000, capacity: 5 };
  const trip = { ...search, roomId: room.id, adults: 4 };
  const { result } = await service.fetchRoomComparison(trip, 'bothAvailable', undefined, room);
  assert.deepEqual(result.search, trip);
  assert.equal(result.dataMode, 'MOCK');
  const expectedBooking = result.sources.BOOKING_COM.offers[0].totalStayPrice;
  assert.ok(expectedBooking > 1_200_000 && expectedBooking < 2_200_000);
  assert.ok(result.sources.AGODA.offers[0].totalStayPrice > 1_200_000);
  const partial = await service.fetchRoomComparison(trip, 'agodaTimeout', undefined, room);
  assert.equal(partial.result.sources.BOOKING_COM.offers[0].totalStayPrice, expectedBooking);
  assert.deepEqual(partial.result.sources.AGODA, { status: 'TIMEOUT', offers: [] });
  const overCapacity = await service.fetchRoomComparison({ ...trip, adults: 6 }, 'bothAvailable', undefined, room);
  assert.equal(overCapacity.result.sources.BOOKING_COM.status, 'NO_COMPARABLE_RATE');
  await assert.rejects(service.fetchRoomComparison(search, 'bothAvailable', undefined, room), { status: 404 });
  await assert.rejects(service.fetchRoomComparison(trip, 'bothAvailable', undefined, { ...room, price: 0 }), /không hợp lệ/);
  assert.equal(transport.mock.callCount(), 0);
});

test('HTTP retries issue a fresh GET, expose server and network errors, and honor cancellation', async (t) => {
  const service = await loadComparisonService('https://prices.example', '');
  const transport = t.mock.method(globalThis, 'fetch', async () => Response.json({
    code: 'RESOURCE_NOT_FOUND', message: 'Không tìm thấy phòng.', status: 404,
  }, { status: 404 }));
  await assert.rejects(service.fetchRoomComparison(search, 'bothAvailable'), { status: 404, code: 'RESOURCE_NOT_FOUND' });
  transport.mock.mockImplementation(async () => { throw new TypeError('network offline'); });
  await assert.rejects(service.fetchRoomComparison(search, 'bothAvailable'), /Không thể kết nối/);
  transport.mock.mockImplementation(async () => Response.json(serverBody()));
  assert.equal((await service.fetchRoomComparison(search, 'agodaTimeout')).result.sources.BOOKING_COM.offers[0].totalStayPrice, 2_735_000);
  transport.mock.mockImplementation((_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
  }));
  const controller = new AbortController();
  const pending = service.fetchRoomComparison(search, 'bothAvailable', controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  await assert.rejects(service.fetchRoomComparison(search, 'bothAvailable', controller.signal), { name: 'AbortError' });
  assert.equal(transport.mock.callCount(), 4);
});

test('HTTP rejects malformed responses, mismatched trips, and incompatible quote fields', async (t) => {
  const service = await loadComparisonService('https://prices.example', '');
  let body;
  const transport = t.mock.method(globalThis, 'fetch', async () => Response.json(body));
  for (const alter of [
    (b) => { delete b.message; }, (b) => { b.code = 'FAILURE'; }, (b) => { b.result.dataMode = 'TEST'; },
    (b) => { b.result.search.checkOut = '2027-02-01'; }, (b) => { b.result.search.roomId = 'other-room'; },
    (b) => { b.result.search.adults = 4; }, (b) => { b.result.search.currency = 'USD'; },
    (b) => { delete b.result.sources.AGODA; }, (b) => { b.result.sources.AGODA.status = 'FAILED'; },
    (b) => { b.result.sources.AGODA.offers = b.result.sources.BOOKING_COM.offers; },
    (b) => { b.result.sources.BOOKING_COM.offers = []; },
    (_b, offer) => { offer.totalStayPrice = -1; }, (_b, offer) => { offer.totalStayPrice = 12.25; },
    (_b, offer) => { offer.mealPlan = 'OTHER'; }, (_b, offer) => { offer.cancellationPolicy = ''; },
    (_b, offer) => { offer.bookingUrl = 'http://booking.example/room'; }, (_b, offer) => { offer.quotedAt = 'yesterday'; },
    (_b, offer) => { offer.quotedAt = '2027-02-30T09:00:00Z'; },
  ]) {
    body = serverBody();
    alter(body, body.result.sources.BOOKING_COM.offers[0]);
    await assert.rejects(service.fetchRoomComparison(search, 'bothAvailable'), /sai định dạng/);
  }
  transport.mock.mockImplementation(async () => new Response('<html></html>'));
  await assert.rejects(service.fetchRoomComparison(search, 'bothAvailable'), /sai định dạng/);
});
