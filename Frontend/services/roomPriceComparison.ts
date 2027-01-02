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
  deepLinkUrl?: string;
  bestValue?: boolean;
  pricePerNight?: number;
  taxesAndFees?: number;
  message?: string;
};

export type SourceResult =
  | { status: 'AVAILABLE'; offers: [RoomOffer, ...RoomOffer[]] }
  | {
      status: typeof emptyStatuses[number];
      offers: [];
    };

export type ComparisonDataMode = 'MOCK' | 'SANDBOX' | 'LIVE';

export type ComparisonResponse = {
  code: 'SUCCESS';
  message: string;
  result: {
    dataMode: ComparisonDataMode;
    search: RoomOfferSearch;
    sources: { STAYFINDER?: SourceResult; BOOKING_COM: SourceResult; AGODA: SourceResult };
  };
};

export function isNumericalBestValue(totalStayPrice: number, lowestTotal: number | null): boolean {
  return lowestTotal !== null && Number.isFinite(totalStayPrice) && totalStayPrice > 0 && totalStayPrice <= lowestTotal;
}

export function isLoopbackOrLocalBaseUrl(baseUrl: string): boolean {
  if (!baseUrl || !baseUrl.trim()) return true;
  try {
    const host = new URL(baseUrl.trim()).hostname.toLowerCase();
    return blockedExternalHosts.has(host) || host.endsWith('.local');
  } catch {
    return true;
  }
}

export function resolveComparisonDataMode(rawMode: unknown, baseUrl = comparisonBaseUrl): ComparisonDataMode {
  if (rawMode === 'MOCK') return 'MOCK';
  if (rawMode === 'SANDBOX') return 'SANDBOX';
  if (rawMode === 'LIVE') return 'LIVE';
  return isLoopbackOrLocalBaseUrl(baseUrl) ? 'SANDBOX' : 'LIVE';
}

export function parseVndAmount(value: unknown, allowZero = false): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const rounded = Math.round(value);
    if (Math.abs(value - rounded) > 1e-9 || !Number.isSafeInteger(rounded)) return null;
    return allowZero ? (rounded >= 0 ? rounded : null) : (rounded > 0 ? rounded : null);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+(?:\.0+)?$/.test(trimmed)) return null;
    const whole = Number(trimmed.split('.')[0]);
    if (!Number.isSafeInteger(whole)) return null;
    return allowZero ? (whole >= 0 ? whole : null) : (whole > 0 ? whole : null);
  }
  return null;
}

const blockedExternalHosts = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]']);

export function canOpenExternalOfferUrl(url: string | null | undefined, dataMode: ComparisonDataMode): boolean {
  if (dataMode !== 'LIVE' || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('https://')) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (!host || parsed.username || parsed.password || blockedExternalHosts.has(host)) return false;
    if (host.endsWith('.local') || host.endsWith('.example') || host.endsWith('.invalid')) return false;
    return true;
  } catch {
    return false;
  }
}

const deluxeRoomId = '7bc99018-65e4-4b22-aad6-ca067f209749';
const seededDeluxeRoomId = 'de000000-0000-4000-8000-000000000204';
export type MockComparisonRoom = { id: string; price: number; capacity: number; stayTotal?: number | null };
const demoDeluxe: MockComparisonRoom = { id: deluxeRoomId, price: 1_000_000, capacity: 3 };
export const demoComparisonRoomIds: Readonly<Partial<Record<string, string>>> = {
  'azure-deluxe': deluxeRoomId,
  'seeded-deluxe': seededDeluxeRoomId,
};

function hashSeed(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function deterministicMockRate(baseNightly: number, nights: number, key: string): { total: number; refundable: boolean } {
  const digest = hashSeed(key);
  // Balanced market spread 0.86x .. 1.14x so OTAs beat StayFinder on some dates/rooms and lose on others.
  const factorBps = 8600 + (digest % 2801);
  const nightly = Math.max(50_000, Math.round((baseNightly * factorBps) / 10_000 / 1_000) * 1_000);
  const feeBps = 400 + ((digest >>> 12) % 801);
  const total = Math.round((nightly * nights * (10_000 + feeBps)) / 10_000 / 1_000) * 1_000;
  const refundable = ((digest >>> 21) & 1) === 1;
  return { total, refundable };
}

function todayHoChiMinhYmd(now = Date.now()): string {
  const ict = new Date(now + 7 * 3600_000);
  return `${ict.getUTCFullYear()}-${String(ict.getUTCMonth() + 1).padStart(2, '0')}-${String(ict.getUTCDate()).padStart(2, '0')}`;
}

// Compare property-local calendar dates in UTC to keep the night count independent of the device timezone.
function dateInUtc(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
}

function mockQuote(totalStayPrice: number, bookingUrl: string, quotedAt: string, refundable: boolean, bestValue: boolean): SourceResult {
  return {
    status: 'AVAILABLE',
    offers: [{
      totalStayPrice,
      mealPlan: 'ROOM_ONLY',
      cancellationPolicy: refundable ? 'Hoàn tiền theo chính sách đối tác' : 'Không hoàn tiền',
      quotedAt,
      bookingUrl,
      bestValue,
    }],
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

  const normalizedPrice = parseVndAmount(room.price);
  const stayfinderTotal = room.stayTotal ?? (normalizedPrice === null ? NaN : normalizedPrice * nights);
  const seedPrefix = `${search.accommodationId ?? 'demo'}:${search.roomId.toLowerCase()}:${search.checkIn}:${search.checkOut}`;
  const bookingQuote = normalizedPrice === null ? { total: NaN, refundable: false } : deterministicMockRate(normalizedPrice, nights, `${seedPrefix}:BOOKING`);
  const agodaQuote = normalizedPrice === null ? { total: NaN, refundable: false } : deterministicMockRate(normalizedPrice, nights, `${seedPrefix}:AGODA`);
  const bookingTotal = bookingQuote.total;
  const agodaTotal = agodaQuote.total;
  if (normalizedPrice === null || !Number.isSafeInteger(stayfinderTotal) || stayfinderTotal <= 0 || !Number.isSafeInteger(bookingTotal)
      || !Number.isSafeInteger(agodaTotal) || !Number.isInteger(room.capacity) || room.capacity < 1) {
    throw new Error('Thông tin phòng không hợp lệ để mô phỏng giá.');
  }
  await mockDelay(signal);
  let sources: ComparisonResponse['result']['sources'];
  if (search.adults > room.capacity) {
    sources = {
      STAYFINDER: { status: 'NO_COMPARABLE_RATE', offers: [] },
      BOOKING_COM: { status: 'NO_COMPARABLE_RATE', offers: [] },
      AGODA: { status: 'NO_COMPARABLE_RATE', offers: [] },
    };
  } else {
    const quotedAt = new Date().toISOString();
    const activeTotals = scenario === 'agodaTimeout' ? [stayfinderTotal, bookingTotal] : [stayfinderTotal, bookingTotal, agodaTotal];
    const minTotal = Math.min(...activeTotals);
    const stayfinderRefundable = search.checkIn > todayHoChiMinhYmd();
    sources = {
      STAYFINDER: {
        status: 'AVAILABLE',
        offers: [{
          totalStayPrice: stayfinderTotal,
          mealPlan: 'ROOM_ONLY',
          cancellationPolicy: stayfinderRefundable ? 'Hủy miễn phí trước ngày nhận phòng' : 'Không hoàn tiền',
          quotedAt,
          bookingUrl: '',
          bestValue: stayfinderTotal <= minTotal,
          pricePerNight: normalizedPrice,
          taxesAndFees: 0,
          message: 'Đặt trực tiếp với StayFinder',
        }],
      },
      BOOKING_COM: mockQuote(bookingTotal, `https://booking.example/offers/${search.roomId}`, quotedAt, bookingQuote.refundable, bookingTotal <= minTotal),
      AGODA: scenario === 'agodaTimeout'
        ? { status: 'TIMEOUT', offers: [] }
        : mockQuote(agodaTotal, `https://agoda.example/offers/${search.roomId}`, quotedAt, agodaQuote.refundable, agodaTotal <= minTotal),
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

function isDirectStayFinderOffer(value: unknown): value is RoomOffer {
  return isRecord(value) && typeof value.totalStayPrice === 'number' && Number.isSafeInteger(value.totalStayPrice)
    && value.totalStayPrice > 0 && mealPlans.some((plan) => plan === value.mealPlan)
    && typeof value.cancellationPolicy === 'string' && value.cancellationPolicy.trim().length > 0
    && isTimestamp(value.quotedAt) && typeof value.bookingUrl === 'string'
    && (value.bookingUrl === '' || isBookingUrl(value.bookingUrl));
}

function isDirectStayFinderSource(value: unknown): value is SourceResult {
  if (!isRecord(value) || !Array.isArray(value.offers)) return false;
  if (value.status === 'AVAILABLE') return value.offers.length > 0 && value.offers.every(isDirectStayFinderOffer);
  return value.offers.length === 0 && emptyStatuses.some((status) => status === value.status);
}

function isExpectedComparison(value: unknown, expected: RoomOfferSearch): value is ComparisonResponse {
  if (!isRecord(value) || value.code !== 'SUCCESS' || typeof value.message !== 'string' || !isRecord(value.result)) return false;
  const { dataMode, search, sources } = value.result;
  return (dataMode === 'MOCK' || dataMode === 'SANDBOX' || dataMode === 'LIVE') && isRecord(search)
    && typeof search.roomId === 'string' && search.roomId.toLowerCase() === expected.roomId.toLowerCase()
    && search.checkIn === expected.checkIn && search.checkOut === expected.checkOut
    && search.adults === expected.adults && search.rooms === expected.rooms && search.currency === expected.currency
    && isRecord(sources) && isSourceResult(sources.BOOKING_COM) && isSourceResult(sources.AGODA)
    && (sources.STAYFINDER === undefined || isDirectStayFinderSource(sources.STAYFINDER));
}

function backendSource(quotes: unknown[], provider: 'STAYFINDER' | 'BOOKING' | 'AGODA', quotedAt: string): SourceResult | undefined {
  const quote = quotes.find((item) => isRecord(item)
    && typeof item.provider === 'string' && item.provider.trim().toUpperCase() === provider);
  if (!isRecord(quote)) {
    return provider === 'STAYFINDER' ? undefined : { status: 'PROVIDER_ERROR', offers: [] };
  }
  const status = typeof quote.status === 'string' ? quote.status.trim().toUpperCase() : '';
  if (status === 'UNAVAILABLE') return { status: 'NO_COMPARABLE_RATE', offers: [] };
  if (status === 'TIMEOUT') return { status: 'TIMEOUT', offers: [] };
  if (status === 'PROVIDER_ERROR') return { status: 'PROVIDER_ERROR', offers: [] };
  if (status !== 'AVAILABLE') return { status: 'PROVIDER_ERROR', offers: [] };

  const totalStayPrice = parseVndAmount(quote.totalPrice);
  if (totalStayPrice === null) return { status: 'PROVIDER_ERROR', offers: [] };

  const rawDeepLink = typeof quote.deepLinkUrl === 'string' && quote.deepLinkUrl.trim()
    ? quote.deepLinkUrl.trim()
    : (typeof quote.bookingUrl === 'string' && quote.bookingUrl.trim() ? quote.bookingUrl.trim() : '');
  const bookingUrl = isBookingUrl(rawDeepLink) ? rawDeepLink : '';
  const refundable = typeof quote.refundable === 'boolean' ? quote.refundable : false;
  const cancellationPolicy = provider === 'STAYFINDER'
    ? (refundable ? 'Linh hoạt theo chính sách chỗ nghỉ' : 'Không hoàn tiền')
    : (refundable ? 'Hoàn tiền theo chính sách đối tác' : 'Không hoàn tiền');
  const pricePerNight = parseVndAmount(quote.pricePerNight);
  const taxesAndFees = parseVndAmount(quote.taxesAndFees, true);
  const message = typeof quote.message === 'string' && quote.message.trim() ? quote.message.trim() : undefined;

  return {
    status: 'AVAILABLE',
    offers: [{
      totalStayPrice,
      mealPlan: 'ROOM_ONLY',
      cancellationPolicy,
      quotedAt,
      bookingUrl,
      ...(rawDeepLink ? { deepLinkUrl: rawDeepLink } : {}),
      bestValue: quote.bestValue === true,
      ...(pricePerNight !== null ? { pricePerNight } : {}),
      ...(taxesAndFees !== null ? { taxesAndFees } : {}),
      ...(message ? { message } : {}),
    }],
  };
}

function mapStayFinderComparison(value: unknown, expected: RoomOfferSearch): ComparisonResponse | null {
  if (!expected.accommodationId || !isRecord(value) || value.code !== 'SUCCESS' || typeof value.message !== 'string'
      || !isRecord(value.result)
      || typeof value.result.accommodationId !== 'string'
      || value.result.accommodationId.toLowerCase() !== expected.accommodationId.toLowerCase()
      || typeof value.result.roomId !== 'string'
      || value.result.roomId.toLowerCase() !== expected.roomId.toLowerCase()
      || value.result.checkIn !== expected.checkIn
      || value.result.checkOut !== expected.checkOut
      || parseVndAmount(value.result.rooms) !== expected.rooms
      || parseVndAmount(value.result.guests) !== expected.adults
      || !Array.isArray(value.result.quotes)) return null;
  const quotedAt = new Date().toISOString();
  const stayfinder = backendSource(value.result.quotes, 'STAYFINDER', quotedAt);
  const booking = backendSource(value.result.quotes, 'BOOKING', quotedAt) ?? { status: 'PROVIDER_ERROR', offers: [] };
  const agoda = backendSource(value.result.quotes, 'AGODA', quotedAt) ?? { status: 'PROVIDER_ERROR', offers: [] };
  const dataMode = resolveComparisonDataMode(value.result.dataMode, comparisonBaseUrl);
  return {
    code: 'SUCCESS', message: value.message,
    result: {
      dataMode,
      search: { ...expected },
      sources: {
        ...(stayfinder ? { STAYFINDER: stayfinder } : {}),
        BOOKING_COM: booking,
        AGODA: agoda,
      },
    },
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
    const friendlyByStatus: Record<number, string> = {
      400: 'Thông tin phòng hoặc ngày lưu trú không hợp lệ.',
      404: 'Không tìm thấy phòng hoặc chỗ nghỉ để so sánh giá.',
      429: 'Hệ thống đang nhận quá nhiều yêu cầu. Vui lòng thử lại sau ít giây.',
    };
    const message = friendlyByStatus[response.status]
      ?? (response.status >= 500 ? 'Dịch vụ so sánh giá tạm thời gián đoạn. Vui lòng thử lại sau.' : `Máy chủ so sánh giá trả lỗi HTTP ${response.status}.`);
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
