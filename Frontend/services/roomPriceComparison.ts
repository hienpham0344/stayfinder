export type ComparisonScenario = 'bothAvailable' | 'agodaTimeout';

const priceSource = process.env.EXPO_PUBLIC_PRICE_API_BASE_URL?.trim();
const comparisonBaseUrl = priceSource === 'mock' ? '' : priceSource || process.env.EXPO_PUBLIC_API_BASE_URL?.trim() || '';
export const comparisonUsesHttp = comparisonBaseUrl.length > 0;

const mealPlans = ['ROOM_ONLY', 'BREAKFAST_INCLUDED', 'HALF_BOARD', 'FULL_BOARD', 'ALL_INCLUSIVE', 'UNKNOWN'] as const;
const emptyStatuses = ['TIMEOUT', 'SOLD_OUT', 'NOT_MAPPED', 'NOT_CONNECTED', 'NO_COMPARABLE_RATE', 'PROVIDER_ERROR'] as const;

export type RoomOfferSearch = {
  accommodationId?: string;
  roomId: string;
  checkIn: string;
  checkOut: string;
  adults: number;
  rooms: 1;
  currency: 'VND';
};

export type RoomOffer = {
  totalStayPrice: number;
  mealPlan: typeof mealPlans[number];
  cancellationPolicy: string;
  quotedAt: string;
  bookingUrl: string;
};

export type SourceResult =
  | { status: 'AVAILABLE'; offers: [RoomOffer, ...RoomOffer[]] }
  | {
      status: typeof emptyStatuses[number];
      offers: [];
    };

export type ComparisonResponse = {
  code: 'SUCCESS';
  message: string;
  result: {
    dataMode: 'MOCK' | 'LIVE';
    search: RoomOfferSearch;
    sources: { BOOKING_COM: SourceResult; AGODA: SourceResult };
  };
};

const deluxeRoomId = '7bc99018-65e4-4b22-aad6-ca067f209749';
export type MockComparisonRoom = { id: string; price: number; capacity: number };
const demoDeluxe: MockComparisonRoom = { id: deluxeRoomId, price: 1_000_000, capacity: 3 };
export const demoComparisonRoomIds: Readonly<Partial<Record<string, string>>> = {
  'azure-deluxe': deluxeRoomId,
};

// Compare property-local calendar dates in UTC to keep the night count independent of the device timezone.
function dateInUtc(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
}

function mockQuote(totalStayPrice: number, bookingUrl: string, quotedAt: string): SourceResult {
  return {
    status: 'AVAILABLE',
    offers: [{ totalStayPrice, mealPlan: 'ROOM_ONLY', cancellationPolicy: 'Không hoàn tiền', quotedAt, bookingUrl }],
  };
}

function validatedNights(search: RoomOfferSearch): number {
  const nights = (dateInUtc(search.checkOut) - dateInUtc(search.checkIn)) / 86_400_000;
  const validRoomId = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(search.roomId);
  if (!validRoomId || !Number.isInteger(nights) || nights < 1 || !Number.isInteger(search.adults)
      || search.adults < 1 || search.rooms !== 1 || search.currency !== 'VND') {
    throw Object.assign(new Error('Thông tin phòng, ngày ở hoặc số khách không hợp lệ.'), {
      status: 400, code: 'VALIDATION_ERROR',
    });
  }
  return nights;
}

function cancelledRequest(): Error {
  return Object.assign(new Error('Yêu cầu so sánh giá đã bị hủy.'), { name: 'AbortError' });
}

function mockDelay(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(cancelledRequest()); return; }
    const cancel = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      reject(cancelledRequest());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', cancel);
      resolve();
    }, 400);
    signal?.addEventListener('abort', cancel);
  });
}

export async function fetchMockRoomComparison(
  request: RoomOfferSearch, scenario: ComparisonScenario, signal?: AbortSignal, room: MockComparisonRoom = demoDeluxe,
): Promise<ComparisonResponse> {
  const search = { ...request };
  const nights = validatedNights(search);
  if (search.roomId.toLowerCase() !== room.id.toLowerCase()) {
    throw Object.assign(new Error('Không tìm thấy phòng.'), { status: 404, code: 'RESOURCE_NOT_FOUND' });
  }

  const bookingTotal = Math.round(room.price * 1.2) * nights;
  const agodaTotal = Math.round(room.price * 1.125) * nights;
  if (!Number.isSafeInteger(room.price) || room.price <= 0 || !Number.isSafeInteger(bookingTotal)
      || !Number.isSafeInteger(agodaTotal) || !Number.isInteger(room.capacity) || room.capacity < 1) {
    throw new Error('Thông tin phòng không hợp lệ để mô phỏng giá.');
  }
  await mockDelay(signal);
  let sources: ComparisonResponse['result']['sources'];
  if (search.adults > room.capacity) {
    sources = { BOOKING_COM: { status: 'NO_COMPARABLE_RATE', offers: [] }, AGODA: { status: 'NO_COMPARABLE_RATE', offers: [] } };
  } else {
    const quotedAt = new Date().toISOString();
    sources = {
      BOOKING_COM: mockQuote(bookingTotal, `https://booking.example/offers/${search.roomId}`, quotedAt),
      AGODA: scenario === 'agodaTimeout'
        ? { status: 'TIMEOUT', offers: [] }
        : mockQuote(agodaTotal, `https://agoda.example/offers/${search.roomId}`, quotedAt),
    };
  }
  return { code: 'SUCCESS', message: 'Success', result: { dataMode: 'MOCK', search, sources } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBookingUrl(value: unknown): boolean {
  if (typeof value !== 'string' || !value.startsWith('https://')) return false;
  try {
    const url = new URL(value);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isTimestamp(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const dateTime = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i.exec(value);
  return !!dateTime && Number.isFinite(dateInUtc(dateTime[1]));
}

function isOffer(value: unknown): value is RoomOffer {
  return isRecord(value) && typeof value.totalStayPrice === 'number' && Number.isSafeInteger(value.totalStayPrice)
    && value.totalStayPrice > 0 && mealPlans.some((plan) => plan === value.mealPlan)
    && typeof value.cancellationPolicy === 'string' && value.cancellationPolicy.trim().length > 0
    && isTimestamp(value.quotedAt) && isBookingUrl(value.bookingUrl);
}

function isSourceResult(value: unknown): value is SourceResult {
  if (!isRecord(value) || !Array.isArray(value.offers)) return false;
  if (value.status === 'AVAILABLE') return value.offers.length > 0 && value.offers.every(isOffer);
  return value.offers.length === 0 && emptyStatuses.some((status) => status === value.status);
}

function isExpectedComparison(value: unknown, expected: RoomOfferSearch): value is ComparisonResponse {
  if (!isRecord(value) || value.code !== 'SUCCESS' || typeof value.message !== 'string' || !isRecord(value.result)) return false;
  const { dataMode, search, sources } = value.result;
  return (dataMode === 'MOCK' || dataMode === 'LIVE') && isRecord(search)
    && typeof search.roomId === 'string' && search.roomId.toLowerCase() === expected.roomId.toLowerCase()
    && search.checkIn === expected.checkIn && search.checkOut === expected.checkOut
    && search.adults === expected.adults && search.rooms === expected.rooms && search.currency === expected.currency
    && isRecord(sources) && isSourceResult(sources.BOOKING_COM) && isSourceResult(sources.AGODA);
}

function backendSource(quotes: unknown[], provider: 'BOOKING' | 'AGODA', quotedAt: string): SourceResult | null {
  const quote = quotes.find((item) => isRecord(item) && item.provider === provider);
  if (!isRecord(quote) || (quote.status !== 'AVAILABLE' && quote.status !== 'UNAVAILABLE')) return null;
  if (quote.status === 'UNAVAILABLE') return { status: 'NO_COMPARABLE_RATE', offers: [] };
  if (!Number.isSafeInteger(quote.totalPrice) || Number(quote.totalPrice) <= 0
      || typeof quote.refundable !== 'boolean' || !isBookingUrl(quote.bookingUrl)) return null;
  return {
    status: 'AVAILABLE',
    offers: [{
      totalStayPrice: Number(quote.totalPrice),
      mealPlan: 'ROOM_ONLY',
      cancellationPolicy: quote.refundable ? 'Hoàn tiền theo chính sách đối tác' : 'Không hoàn tiền',
      quotedAt,
      bookingUrl: String(quote.bookingUrl),
    }],
  };
}

function mapStayFinderComparison(value: unknown, expected: RoomOfferSearch): ComparisonResponse | null {
  if (!expected.accommodationId || !isRecord(value) || value.code !== 'SUCCESS' || typeof value.message !== 'string'
      || !isRecord(value.result) || value.result.accommodationId !== expected.accommodationId
      || value.result.roomId !== expected.roomId || value.result.checkIn !== expected.checkIn
      || value.result.checkOut !== expected.checkOut || value.result.rooms !== expected.rooms
      || value.result.guests !== expected.adults || !Array.isArray(value.result.quotes)) return null;
  const quotedAt = new Date().toISOString();
  const booking = backendSource(value.result.quotes, 'BOOKING', quotedAt);
  const agoda = backendSource(value.result.quotes, 'AGODA', quotedAt);
  if (!booking || !agoda) return null;
  return {
    code: 'SUCCESS', message: value.message,
    result: { dataMode: 'MOCK', search: { ...expected }, sources: { BOOKING_COM: booking, AGODA: agoda } },
  };
}

function offersUrl(search: RoomOfferSearch): string {
  let base: URL;
  try {
    base = new URL(comparisonBaseUrl);
    if (!['http:', 'https:'].includes(base.protocol) || !base.hostname || base.username || base.password || base.search || base.hash) {
      throw new Error();
    }
  } catch {
    throw new Error('Địa chỉ máy chủ so sánh giá không hợp lệ.');
  }
  const query = new URLSearchParams({
    checkIn: search.checkIn, checkOut: search.checkOut, adults: String(search.adults),
    rooms: String(search.rooms), currency: search.currency,
  });
  if (search.accommodationId) {
    query.delete('adults');
    query.delete('currency');
    query.set('roomId', search.roomId);
    query.set('guests', String(search.adults));
    return `${base.href.replace(/\/+$/, '')}/api/accommodations/${encodeURIComponent(search.accommodationId)}/price-comparison?${query}`;
  }
  return `${base.href.replace(/\/+$/, '')}/api/rooms/${encodeURIComponent(search.roomId)}/offers?${query}`;
}

export async function fetchRoomComparison(
  request: RoomOfferSearch, scenario: ComparisonScenario, signal?: AbortSignal, mockRoom?: MockComparisonRoom,
): Promise<ComparisonResponse> {
  if (signal?.aborted) throw cancelledRequest();
  if (!comparisonUsesHttp) return fetchMockRoomComparison(request, scenario, signal, mockRoom);
  const search = { ...request };
  validatedNights(search);
  const url = offersUrl(search);
  // The shared API client unwraps result. Here the complete envelope and the echoed trip must be checked.
  let response: Response;
  try {
    response = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' }, credentials: 'omit', signal });
  } catch {
    if (signal?.aborted) throw cancelledRequest();
    throw new Error('Không thể kết nối máy chủ so sánh giá.');
  }
  const body: unknown = await response.json().catch(() => undefined);
  if (signal?.aborted) throw cancelledRequest();
  if (!response.ok) {
    const message = isRecord(body) && typeof body.message === 'string' && body.message.trim()
      ? body.message : `Máy chủ so sánh giá trả lỗi HTTP ${response.status}.`;
    throw Object.assign(new Error(message), { status: response.status, code: isRecord(body) ? body.code : undefined });
  }
  if (search.accommodationId) {
    const mapped = mapStayFinderComparison(body, search);
    if (!mapped) throw new Error('Phản hồi so sánh giá không khớp yêu cầu hoặc sai định dạng.');
    return mapped;
  }
  if (!isExpectedComparison(body, search)) throw new Error('Phản hồi so sánh giá không khớp yêu cầu hoặc sai định dạng.');
  return body;
}
