import { apiErrorMessage } from '../utils/apiErrorMessage.ts';
import {
  buildRecommendationsQuery,
  type AccommodationSortField,
  type RecommendationsQueryInput,
  type SortDirection,
} from '../utils/frontendFlows.ts';

const configuredBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, '') ?? '';
export const apiBaseUrl = configuredBaseUrl;

export type DemoManagementApi = {
  adminStatistics: () => Promise<ManagementStatistics>;
  adminUsers: (page?: number, role?: string) => Promise<ApiPage<ManagementAccount>>;
  adminUpdateUser: (id: string, request: { role: string; enabled: boolean; reason: string; version: number }) => Promise<ManagementAccount>;
  adminApplications: (page?: number, status?: string) => Promise<ApiPage<ManagementApplication>>;
  adminDecideApplication: (id: string, decision: { approved: boolean; reason: string; version: number }) => Promise<ManagementApplication>;
  adminAccommodations: (page?: number, status?: string) => Promise<ApiPage<ManagementAccommodation>>;
  adminAccommodationDetail?: (id: string) => Promise<ManagementPropertyDetail>;
  adminAccommodationRooms?: (id: string, page?: number) => Promise<ApiPage<ManagementRoom>>;
  adminModerateAccommodation: (id: string, request: { status: string; reason: string; version: number }) => Promise<ManagementAccommodation>;
  adminReviews: (page?: number, hidden?: boolean) => Promise<ApiPage<ManagementReview>>;
  adminModerateReview: (id: string, request: { hidden: boolean; reason: string; version: number }) => Promise<ManagementReview>;
  adminBookings: (page?: number, status?: string, userId?: string) => Promise<ApiPage<ManagementBooking>>;
  adminPayments: (page?: number, status?: string, bookingId?: string) => Promise<ApiPage<ManagementPayment>>;
  partnerStatistics: () => Promise<ManagementStatistics>;
  partnerAccommodations: (page?: number, status?: string) => Promise<ApiPage<ManagementAccommodation>>;
  partnerCatalogOptions: () => Promise<{ accommodationTypes: CatalogOption[]; roomTypes: CatalogOption[] }>;
  partnerCreateAccommodation: (data: unknown) => Promise<{ accommodation: ManagementAccommodation; imageUrls: string[]; featureIds: string[] }>;
  partnerRooms: (accommodationId: string, page?: number) => Promise<ApiPage<ManagementRoom>>;
  partnerCreateRoom: (accommodationId: string, data: unknown) => Promise<ManagementRoom>;
  partnerUpdateRoom: (accommodationId: string, roomId: string, data: unknown) => Promise<ManagementRoom>;
  partnerBooking: (id: string) => Promise<ManagementBookingDetail>;
  partnerBookings: (page?: number, status?: string) => Promise<ApiPage<ManagementBooking>>;
  partnerPayments: (page?: number) => Promise<ApiPage<ApiPayment>>;
};

let demoManagementApi: DemoManagementApi | null = null;
export function registerDemoManagementApi(adapter: DemoManagementApi) {
  demoManagementApi = adapter;
}

export const apiEnabled = configuredBaseUrl.length > 0;

export type AdminSuspensionDecision = 'KEEP' | 'TRANSFER' | 'CANCEL';
export type AdminSuspensionImpact = {
  impactKey: string;
  accommodation: { id: string; name: string; status: string; version: number };
  futureBookings: Array<{
    bookingId: string; userId: string; status: string;
    affectedDetails: Array<{ detailId: string; checkIn: string; checkOut: string; subtotal: number; netAmount: number; guests: number }>;
    affectedSubtotal: number; affectedNetAmount: number;
  }>;
  affectedDetailCount: number; affectedSubtotal: number; affectedNetAmount: number;
};
export type AdminSuspensionRequest = {
  impactKey: string;
  reason: string;
  expectedVersion: number;
} & (
  | { decision: 'TRANSFER'; replacementAccommodationId: string }
  | { decision: 'KEEP' | 'CANCEL'; replacementAccommodationId?: never }
);
export type AdminSuspensionResult = {
  decision: AdminSuspensionDecision;
  accommodationId: string;
  affectedDetailCount: number;
  affectedSubtotal: number;
  affectedNetAmount: number;
  status: string;
};

export function suspensionRequest(impact: AdminSuspensionImpact, decision: AdminSuspensionDecision,
                                  reason: string, replacement?: ManagementAccommodation): AdminSuspensionRequest | null {
  const { accommodation, impactKey } = impact;
  if (accommodation.status !== 'ACTIVE' || !impactKey?.trim() || !reason.trim() || reason.length > 1000) return null;
  const base = { reason: reason.trim(), expectedVersion: accommodation.version, impactKey };
  if (decision !== 'TRANSFER') return { ...base, decision };
  if (replacement?.status !== 'ACTIVE' || !replacement.id || replacement.id === accommodation.id) return null;
  return { ...base, decision, replacementAccommodationId: replacement.id };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly diagnosticId?: string;
  constructor(message: string, status: number, code?: string, diagnosticId?: string) {
    super(message);
    this.diagnosticId = diagnosticId;
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

type Envelope<T> = { code: string; message: string; result: T };
export function accessDenied(error: unknown) {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}
export type UnauthorizedHandler = (expiredToken: string, path: string) => void;
const unauthorizedHandlers = new Set<UnauthorizedHandler>();
export function onUnauthorizedResponse(handler: UnauthorizedHandler): () => void {
  unauthorizedHandlers.add(handler);
  return () => {
    unauthorizedHandlers.delete(handler);
  };
}

type ErrorBody = { code?: string; message?: string; diagnosticId?: string };
type RequestOptions = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; token?: string; body?: unknown; signal?: AbortSignal };
const READ_TIMEOUT_MS = 20000;

export async function apiRequest<T>(path: string, options: RequestOptions = {}, baseUrl = configuredBaseUrl,
                                    transport: typeof fetch = fetch): Promise<T> {
  if (!/^https?:\/\//.test(baseUrl)) throw new ApiError('Chưa thể kết nối dịch vụ. Vui lòng thử lại sau.', 0);
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const deadline = new AbortController();
  const cancel = () => deadline.abort();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; deadline.abort(); }, READ_TIMEOUT_MS);
  if (options.signal) {
    if (options.signal.aborted) cancel();
    else options.signal.addEventListener('abort', cancel, { once: true });
  }
  try {
    const response = await transport(`${baseUrl}${path}`, {
      method: options.method ?? 'GET', headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body), signal: deadline.signal,
    });
    const body = await response.json().catch((error: unknown) => {
      if (deadline.signal.aborted || options.signal?.aborted) throw error;
      return null;
    }) as (Envelope<T> & ErrorBody) | null;
    if (!response.ok || !body || body.code !== 'SUCCESS') {
      if (response.status === 401 && options.token && path !== '/api/auth/logout' && path !== '/api/users/me/password') {
        for (const handler of unauthorizedHandlers) {
          try { handler(options.token, path); } catch {}
        }
      }
      throw new ApiError(apiErrorMessage(response.status, body?.code, path), response.status, body?.code, body?.diagnosticId);
    }
    return body.result;
  } catch (error) {
    if (timedOut) throw new ApiError('Máy chủ phản hồi quá lâu. Vui lòng thử lại.', 0);
    if (options.signal?.aborted) throw error;
    if (error instanceof ApiError) throw error;
    throw new ApiError(apiErrorMessage(0), 0);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
  }
}

export type ApiPage<T> = { content: T[]; totalPages: number; number: number; totalElements: number; size: number; first: boolean; last: boolean };
export type PageParams = { page?: number; size?: number; sort?: string };

export function listQuery(params: PageParams & Record<string, string | number | undefined> = {}): string {
  const { page = 0, size = 20, sort, ...rest } = params;
  const query = new URLSearchParams({ page: String(Math.max(0, page)), size: String(size) });
  if (sort) query.set('sort', sort);
  for (const [key, value] of Object.entries(rest)) if (value !== undefined && value !== '') query.set(key, String(value));
  return query.toString();
}

export async function fetchAllPages<T>(load: (page: number) => Promise<ApiPage<T>>, maxPages = 50): Promise<T[]> {
  const items: T[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const result = await load(page);
    items.push(...result.content);
    if (result.last || result.number + 1 >= result.totalPages) break;
  }
  return items;
}

export function favoriteCheckQuery(ids: string[]): string {
  const query = new URLSearchParams();
  ids.forEach((id) => query.append('accommodationIds', id));
  return query.toString();
}
export type AccommodationQuery = {
  q?: string;
  typeId?: string;
  featureIds?: string[];
  minPrice?: number;
  maxPrice?: number;
  checkIn?: string;
  checkOut?: string;
  guests?: number;
  sort?: AccommodationSortField;
  direction?: SortDirection;
};

export function pageQuery(page = 0, filters: AccommodationQuery = {}): string {
  const params = new URLSearchParams({ page: String(Math.max(0, page)), size: '20' });
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, Array.isArray(value) ? value.join(',') : String(value));
  }
  return params.toString();
}
export type ApiAccommodation = {
  id: string; name: string; address: string | null; description: string | null;
  basePrice: number | null; latitude: number | null; longitude: number | null;
  status: string; typeId: string | null;
  matchedRoomId?: string | null; matchedPrice?: number | null; thumbnailUrl?: string | null;
  stayTotal?: number | null;
};
export type ApiAccommodationDetail = {
  accommodation: ApiAccommodation; images: { id: string; url: string }[];
  features: { id: string; name: string }[];
};
export type ApiRoom = {
  id: string; accommodationId: string; name: string; description: string | null;
  price: number | null; status: string; roomTypeId: string | null;
  stayTotal?: number | null;
  capacity?: number;
};
export type ApiBookingDetail = {
  stayStatus?: 'EXPECTED' | 'IN' | 'OUT' | 'ABSENT' | 'CANCELLED'; netAmount?: number | null;
  id: string; roomSnapshotId: string; checkInDate: string; checkOutDate: string;
  quantity: number; guests?: number | null; subtotal: number; accommodationId: string | null;
  accommodationName: string | null; roomId: string | null; roomName: string | null;
};
export type ApiBooking = {
  id: string; userId: string; totalPrice: number; status: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED';
  subtotal?: number | null; discountAmount?: number | null;
  promotionId?: string | null; promotionCode?: string | null;
  promotionDiscountAmount?: number | null; rewardDiscountAmount?: number | null;
  createdAt: string; details: ApiBookingDetail[]; expiresAt: string | null; cancellationReason: string | null;
};
export type ApiPayment = {
  id: string; bookingId: string; amount: number; status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED';
  paymentCode: string; transactionId: string | null; createdAt: string; receivingAccountNumber: string;
  receivingBankCode?: string | null; qrImageUrl?: string | null;
};
export type ApiUser = {
  id: string; fullName: string; email: string; phone: string | null; role: string;
  avatarUrl: string | null; loyaltyPoints: number | null; loyaltyTier: number | null;
};
export type ApiAuth = { token: string; user: ApiUser };
export type ApiFavorite = { id: string; accommodationId: string };
export type ApiReview = { id: string; userId: string; bookingId: string; accommodationId: string; rating: number; comment: string; createdAt: string; hidden?: boolean; reply?: string | null; repliedAt?: string | null };
export type ApiRewardAccount = { points: number; currency: string; earnVndPerPoint: number };
export type ApiRewardCatalog = { id: string; name: string; pointsCost: number; discountAmount: number; minSpend: number; validityDays: number };
export type ApiRewardVoucher = {
  id: string; catalogId: string; pointsCost?: number; discountAmount: number; minSpend?: number;
  status: string; expiresAt: string; bookingId?: string | null; reservedUntil?: string | null;
};

export type BookingRequest = ({ roomId: string; roomIds?: never } | { roomIds: string[]; roomId?: never }) & {
  accommodationId: string; checkIn: string; checkOut: string;
  quantity: number; guests: number; voucherId?: string; promotionCode?: string;
  expectedTotalPrice?: number;
};
export type ApiBookingQuote = {
  subtotal: number; promotionDiscountAmount: number; rewardDiscountAmount: number;
  discountAmount: number; totalPrice: number; promotionId: string | null;
  promotionCode: string | null; voucherId: string | null;
};
export type PartnerPromotion = {
  id: string; accommodationId: string; accommodationName: string; code: string; title: string;
  discountPercent: number; minSpend: number; usageLimit: number; used: number; reserved: number;
  validUntil: string; active: boolean; version: number; createdAt: string;
};
export type CreatePartnerPromotion = {
  accommodationId: string; code: string; title: string; discountPercent: number;
  minSpend: number; usageLimit: number; validUntil: string;
};
export type PartnerReview = {
  id: string; bookingId: string; accommodationId: string; guestName: string; stayName: string;
  roomName: string; rating: number; createdAt: string; comment: string | null;
  reply: string | null; repliedAt: string | null; hidden: boolean; version: number;
};
export type PartnerReviewStatistics = {
  totalReviews: number; averageRating: number; repliedCount: number;
  unrepliedCount: number; satisfiedCount: number; hiddenCount: number;
};
export type ManagementPropertyDetail = { accommodation: ManagementAccommodation; imageUrls: string[]; featureIds: string[] };
export type DeferredCompletion = { bookingId: string; status: string; deferredUntil: string; deferredAt: string; deferredBy: string; reason: string };

// Management / Admin / Partner Types
export type ManagementAccount = {
  id: string; fullName: string; email: string; phone: string | null;
  role: 'CUSTOMER' | 'PARTNER' | 'ADMIN'; enabled: boolean; version: number;
};
export type ManagementApplication = {
  id: string; userId: string | null; businessName: string; description: string;
  email?: string; representative?: string; phone?: string; address?: string; taxCode?: string; registrationNumber?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED'; reason: string | null;
  reviewedBy: string | null; createdAt: string; reviewedAt: string | null; version: number;
};
export type ManagementAccommodation = {
  id: string; partnerId: string; typeId: string | null; name: string;
  address: string; description: string | null; latitude: number | null; longitude: number | null;
  basePrice: number; status: 'PENDING' | 'ACTIVE' | 'INACTIVE';
  createdAt: string; version: number;
};
export type RoomCalendarRange = { from: string; until: string };
export type RoomAvailability = 'OPEN' | 'BLOCKED' | 'EXTERNAL';
export type RoomCalendarDay = {
  date: string; state: RoomAvailability | 'RESERVED';
  basePrice: number; price: number; customPrice: number | null;
};
export type RoomCalendarPrices = RoomCalendarRange & { price: number | null; weekendsOnly: boolean };
export type ManagementRoom = {
  id: string; accommodationId: string; roomTypeId: string | null; name: string;
  description: string | null; price: number; capacity: number; status: 'AVAILABLE' | 'UNAVAILABLE' | 'MAINTENANCE';
  createdAt: string; version: number;
};
export type ManagementReview = ApiReview & { hidden: boolean; version: number };
export type ManagementBooking = {
  id: string; userId: string; subtotal: number; discountAmount: number;
  totalPrice: number; status: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED';
  createdAt: string; expiresAt: string | null; cancellationReason: string | null;
  promotionCode?: string | null; promotionDiscountAmount?: number; rewardDiscountAmount?: number;
  completionDeferredUntil?: string | null; completionDeferralReason?: string | null;
};
export type ManagementPayment = Pick<ApiPayment, 'id' | 'bookingId' | 'amount' | 'transactionId' | 'status' | 'createdAt'>;
export type ManagementBookingDetail = {
  booking: ManagementBooking;
  details: { id: string; accommodationId: string | null; accommodationName: string | null;
    roomId: string | null; roomName: string | null; checkIn: string; checkOut: string;
    quantity: number; guests: number; subtotal: number }[];
};
export type CatalogOption = { id: string; name: string };
export type ManagementStatistics = {
  totalBookings: number; pendingBookings: number; cancelledBookings: number;
  completedBookings: number; receivedRevenue: number;
};

export const stayApi = {
  forgotPassword: (email: string) => apiRequest<boolean>('/api/auth/forgot-password', { method: 'POST', body: { email } }),
  resetPassword: (token: string, password: string) => apiRequest<boolean>('/api/auth/reset-password', { method: 'POST', body: { token, password } }),
  catalogMetadata: () => apiRequest<{ types: CatalogOption[]; features: CatalogOption[] }>('/api/accommodations/metadata'),
  accommodationsPage: (page = 0, filters: AccommodationQuery = {}) => apiRequest<ApiPage<ApiAccommodation>>(`/api/accommodations?${pageQuery(page, filters)}`),
  recommendations: (query: RecommendationsQueryInput = {}, token?: string, signal?: AbortSignal) =>
    apiRequest<ApiAccommodation[]>(`/api/recommendations?${buildRecommendationsQuery(query)}`, { token, signal }),
  bookingsPage: (token: string, page = 0) => apiRequest<ApiPage<ApiBooking>>(`/api/bookings?${pageQuery(page)}`, { token }),
  wishlistPage: (token: string, page = 0) => apiRequest<ApiPage<ApiAccommodation>>(`/api/favorites/accommodations?${pageQuery(page)}`, { token }),
  logout: (token: string) => apiRequest<null>('/api/auth/logout', { method: 'POST', token }),
  rewardAccount: (token: string) => apiRequest<ApiRewardAccount>('/api/rewards/account', { token }),
  rewardCatalog: (token: string, page = 0) => apiRequest<ApiPage<ApiRewardCatalog>>(`/api/rewards/catalog?${pageQuery(page)}`, { token }),
  rewardVouchers: (token: string, page = 0) => apiRequest<ApiPage<ApiRewardVoucher>>(`/api/rewards/vouchers?${pageQuery(page)}`, { token }),
  redeemReward: (catalogId: string, idempotencyKey: string, token: string) => apiRequest<ApiRewardVoucher>('/api/rewards/redeem', { method: 'POST', token, body: { catalogId, idempotencyKey } }),
  login: (email: string, password: string) => apiRequest<ApiAuth>('/api/auth/login', { method: 'POST', body: { email, password } }),
  register: (fullName: string, email: string, password: string) =>
    apiRequest<boolean>('/api/auth/register', { method: 'POST', body: { fullName, email, password } }),
  resendVerification: (email: string) => apiRequest<boolean>('/api/auth/resend-verification', { method: 'POST', body: { email } }),
  verifyEmail: (token: string, password: string) => apiRequest<boolean>('/api/auth/verify-email', { method: 'POST', body: { token, password } }),
  me: (token: string) => apiRequest<ApiUser>('/api/users/me', { token }),
  updateProfile: (token: string, profile: { fullName: string; phone: string }) =>
    apiRequest<ApiUser>('/api/users/me', { method: 'PATCH', token, body: profile }),
  changePassword: (token: string, currentPassword: string, newPassword: string) =>
    apiRequest<null>('/api/users/me/password', { method: 'PUT', token, body: { currentPassword, newPassword } }),
  accommodation: (id: string) => apiRequest<ApiAccommodationDetail>(`/api/accommodations/${encodeURIComponent(id)}`),
  rooms: (id: string, checkIn: string, checkOut: string, guests: number, paging: PageParams = {}) =>
    apiRequest<ApiPage<ApiRoom>>(`/api/accommodations/${encodeURIComponent(id)}/rooms?${listQuery({ checkIn, checkOut, guests, ...paging })}`),
  getRoom: (accommodationId: string, roomId: string) =>
    apiRequest<ApiRoom>(`/api/accommodations/${encodeURIComponent(accommodationId)}/rooms/${encodeURIComponent(roomId)}`),
  favorites: (token: string, paging: PageParams = {}) => apiRequest<ApiPage<ApiFavorite>>(`/api/favorites?${listQuery(paging)}`, { token }),
  checkFavorites: (ids: string[], token: string) =>
    ids.length === 0 ? Promise.resolve<string[]>([]) : apiRequest<string[]>(`/api/favorites/check?${favoriteCheckQuery(ids)}`, { token }),
  addFavorite: (id: string, token: string) => apiRequest<ApiFavorite>(`/api/favorites/${encodeURIComponent(id)}`, { method: 'PUT', token }),
  removeFavorite: (id: string, token: string) => apiRequest<null>(`/api/favorites/${encodeURIComponent(id)}`, { method: 'DELETE', token }),
  booking: (id: string, token: string) => apiRequest<ApiBooking>(`/api/bookings/${encodeURIComponent(id)}`, { token }),
  quoteBooking: (request: BookingRequest, token: string, signal?: AbortSignal) =>
    apiRequest<ApiBookingQuote>('/api/bookings/quote', { method: 'POST', token, body: request, signal }),
  createBooking: (request: BookingRequest, token: string) =>
    apiRequest<ApiBooking>('/api/bookings', { method: 'POST', token, body: request }),
  cancelBooking: (id: string, token: string) => apiRequest<ApiBooking>(`/api/bookings/${encodeURIComponent(id)}/cancel`, { method: 'POST', token }),
  payments: (bookingId: string, token: string, paging: PageParams = {}) => apiRequest<ApiPage<ApiPayment>>(`/api/bookings/${encodeURIComponent(bookingId)}/payments?${listQuery(paging)}`, { token }),
  getPendingBookingPayment: (bookingId: string, token: string) => apiRequest<ApiPayment>(`/api/bookings/${encodeURIComponent(bookingId)}/payments/pending`, { token }),
  createPayment: (bookingId: string, token: string) => apiRequest<ApiPayment>(`/api/bookings/${encodeURIComponent(bookingId)}/payments`, { method: 'POST', token }),
  reviews: (accommodationId: string, paging: PageParams = {}) => apiRequest<ApiPage<ApiReview>>(`/api/accommodations/${encodeURIComponent(accommodationId)}/reviews?${listQuery(paging)}`),
  getBookingReview: (bookingId: string, token: string) => apiRequest<ApiReview | null>(`/api/bookings/${encodeURIComponent(bookingId)}/review`, { token }),
  createReview: (accommodationId: string, bookingId: string, rating: number, comment: string, token: string) =>
    apiRequest<ApiReview>(`/api/accommodations/${encodeURIComponent(accommodationId)}/reviews`, { method: 'POST', token, body: { bookingId, rating, comment } }),
  updateReview: (reviewId: string, rating: number, comment: string, token: string) =>
    apiRequest<ApiReview>(`/api/reviews/${encodeURIComponent(reviewId)}`, { method: 'PATCH', token, body: { rating, comment } }),

  // Admin APIs
  adminStatistics: (token: string) =>
    !apiEnabled && demoManagementApi ? demoManagementApi.adminStatistics() : apiRequest<ManagementStatistics>('/api/admin/statistics', { token }),
  adminUsers: (token: string, page = 0, role?: string, enabled?: boolean) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.adminUsers(page, role)
      : apiRequest<ApiPage<ManagementAccount>>(`/api/admin/users?${listQuery({ page, role, enabled: enabled === undefined ? undefined : String(enabled) })}`, { token }),
  adminUpdateUser: (id: string, request: { role: string; enabled: boolean; reason: string; version: number }, token: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.adminUpdateUser(id, request)
      : apiRequest<ManagementAccount>(`/api/admin/users/${id}`, { method: 'PATCH', token, body: request }),
  adminApplications: (token: string, page = 0, status?: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.adminApplications(page, status)
      : apiRequest<ApiPage<ManagementApplication>>(`/api/admin/partner-applications?${new URLSearchParams({ page: String(page), size: '20', ...(status ? { status } : {}) }).toString()}`, { token }),
  adminDecideApplication: (id: string, decision: { approved: boolean; reason: string; version: number }, token: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.adminDecideApplication(id, decision)
      : apiRequest<ManagementApplication>(`/api/admin/partner-applications/${id}/decision`, { method: 'POST', token, body: decision }),
  adminAccommodations: (token: string, page = 0, status?: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.adminAccommodations(page, status)
      : apiRequest<ApiPage<ManagementAccommodation>>(`/api/admin/accommodations?${new URLSearchParams({ page: String(page), size: '20', ...(status ? { status } : {}) }).toString()}`, { token }),
  adminAccommodationDetail: (id: string, token: string) =>
    !apiEnabled && demoManagementApi?.adminAccommodationDetail
      ? demoManagementApi.adminAccommodationDetail(id)
      : apiRequest<ManagementPropertyDetail>(`/api/admin/accommodations/${encodeURIComponent(id)}`, { token }),
  adminAccommodationRooms: (id: string, token: string, page = 0) =>
    !apiEnabled && demoManagementApi?.adminAccommodationRooms
      ? demoManagementApi.adminAccommodationRooms(id, page)
      : apiRequest<ApiPage<ManagementRoom>>(`/api/admin/accommodations/${encodeURIComponent(id)}/rooms?${listQuery({ page })}`, { token }),
  adminAccommodationSuspensionImpact: async (id: string, token: string) => {
    const impact = await apiRequest<AdminSuspensionImpact>(`/api/admin/accommodations/${encodeURIComponent(id)}/suspension-impact`, { token });
    if (impact?.accommodation?.id !== id || impact.accommodation.status !== 'ACTIVE'
      || typeof impact.impactKey !== 'string' || !impact.impactKey.trim()
      || !Number.isSafeInteger(impact.accommodation.version) || impact.accommodation.version < 0) {
      throw new Error('Không thể xác minh tác động. Hãy tải lại danh sách chỗ nghỉ.');
    }
    return impact;
  },
  adminAccommodationSuspension: (id: string, request: AdminSuspensionRequest, token: string) =>
    apiRequest<AdminSuspensionResult>(`/api/admin/accommodations/${encodeURIComponent(id)}/suspension`, { method: 'PUT', token, body: request }),
  adminModerateAccommodation: (id: string, request: { status: string; reason: string; version: number }, token: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.adminModerateAccommodation(id, request)
      : apiRequest<ManagementAccommodation>(`/api/admin/accommodations/${id}/moderation`, { method: 'POST', token, body: request }),
  adminReviews: (token: string, page = 0, hidden?: boolean) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.adminReviews(page, hidden)
      : apiRequest<ApiPage<ManagementReview>>(`/api/admin/reviews?${listQuery({ page, hidden: hidden === undefined ? undefined : String(hidden) })}`, { token }),
  adminModerateReview: (id: string, request: { hidden: boolean; reason: string; version: number }, token: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.adminModerateReview(id, request)
      : apiRequest<ManagementReview>(`/api/admin/reviews/${id}/moderation`, { method: 'POST', token, body: request }),
  adminBookings: (token: string, page = 0, status?: string, userId?: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.adminBookings(page, status, userId)
      : apiRequest<ApiPage<ManagementBooking>>(`/api/admin/bookings?${listQuery({ page, status, userId })}`, { token }),
  adminPayments: (token: string, page = 0, status?: string, bookingId?: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.adminPayments(page, status, bookingId)
      : apiRequest<ApiPage<ManagementPayment>>(`/api/admin/payments?${listQuery({ page, status, bookingId })}`, { token }),

  submitPartnerApplication: (request: { businessName: string; description: string }, token: string) =>
    apiRequest<ManagementApplication>('/api/partner-applications', { method: 'POST', token, body: request }),
  myPartnerApplication: (token: string) => apiRequest<ManagementApplication | null>('/api/partner-applications/me', { token }),


  // Partner APIs
  partnerReviews: (token: string, page = 0, filters: { accommodationId?: string; rating?: number; replied?: boolean } = {}) =>
    apiRequest<ApiPage<PartnerReview>>(`/api/partner/reviews?${listQuery({ page, ...filters, replied: filters.replied === undefined ? undefined : String(filters.replied) })}`, { token }),
  partnerReviewStatistics: (token: string, accommodationId?: string) =>
    apiRequest<PartnerReviewStatistics>(`/api/partner/reviews/statistics${accommodationId ? `?accommodationId=${encodeURIComponent(accommodationId)}` : ''}`, { token }),
  replyPartnerReview: (id: string, request: { reply: string; version: number }, token: string) =>
    apiRequest<PartnerReview>(`/api/partner/reviews/${encodeURIComponent(id)}/reply`, { method: 'PUT', token, body: request }),
  partnerPromotions: (token: string, page = 0, accommodationId?: string) =>
    apiRequest<ApiPage<PartnerPromotion>>(`/api/partner/promotions?${listQuery({ page, accommodationId })}`, { token }),
  createPartnerPromotion: (request: CreatePartnerPromotion, token: string) =>
    apiRequest<PartnerPromotion>('/api/partner/promotions', { method: 'POST', token, body: request }),
  setPartnerPromotionActive: (id: string, request: { active: boolean; version: number }, token: string) =>
    apiRequest<PartnerPromotion>(`/api/partner/promotions/${encodeURIComponent(id)}/status`, { method: 'POST', token, body: request }),
  partnerAccommodation: (id: string, token: string) =>
    apiRequest<ManagementPropertyDetail>(`/api/partner/accommodations/${encodeURIComponent(id)}`, { token }),
  partnerUpdateAccommodation: (id: string, data: unknown, token: string) =>
    apiRequest<ManagementPropertyDetail>(`/api/partner/accommodations/${encodeURIComponent(id)}`, { method: 'PUT', token, body: data }),
  partnerDeactivateAccommodation: (id: string, request: { version: number }, token: string) =>
    apiRequest<ManagementAccommodation>(`/api/partner/accommodations/${encodeURIComponent(id)}/deactivate`, { method: 'POST', token, body: request }),
  partnerDeactivateRoom: (accommodationId: string, roomId: string, request: { version: number }, token: string) =>
    apiRequest<ManagementRoom>(`/api/partner/accommodations/${encodeURIComponent(accommodationId)}/rooms/${encodeURIComponent(roomId)}/deactivate`, { method: 'POST', token, body: request }),
  partnerDeferCompletion: (bookingId: string, request: { deferUntil: string; reason: string }, token: string) =>
    apiRequest<DeferredCompletion>(`/api/partner/bookings/${encodeURIComponent(bookingId)}/defer-completion`, { method: 'POST', token, body: request }),
  partnerStatistics: (token: string) =>
    !apiEnabled && demoManagementApi ? demoManagementApi.partnerStatistics() : apiRequest<ManagementStatistics>('/api/partner/statistics', { token }),
  partnerAccommodations: (token: string, page = 0, status?: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.partnerAccommodations(page, status)
      : apiRequest<ApiPage<ManagementAccommodation>>(`/api/partner/accommodations?${new URLSearchParams({ page: String(page), size: '20', ...(status ? { status } : {}) })}`, { token }),
  partnerCatalogOptions: (token: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.partnerCatalogOptions()
      : apiRequest<{ accommodationTypes: CatalogOption[]; roomTypes: CatalogOption[] }>('/api/partner/accommodations/catalog-options', { token }),
  partnerCreateAccommodation: (data: unknown, token: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.partnerCreateAccommodation(data)
      : apiRequest<{ accommodation: ManagementAccommodation; imageUrls: string[]; featureIds: string[] }>('/api/partner/accommodations', { method: 'POST', token, body: data }),
  partnerRooms: (accommodationId: string, token: string, page = 0) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.partnerRooms(accommodationId, page)
      : apiRequest<ApiPage<ManagementRoom>>(`/api/partner/accommodations/${encodeURIComponent(accommodationId)}/rooms?page=${page}&size=20`, { token }),
  partnerRoomCalendar: (roomId: string, { from, until }: RoomCalendarRange, token: string) =>
    apiRequest<RoomCalendarDay[]>(`/api/partner/rooms/${encodeURIComponent(roomId)}/calendar?from=${encodeURIComponent(from)}&until=${encodeURIComponent(until)}`, { token }),
  partnerUpdateRoomCalendar: (roomId: string, request: RoomCalendarRange & { state: RoomAvailability }, token: string) =>
    apiRequest<RoomCalendarDay[]>(`/api/partner/rooms/${encodeURIComponent(roomId)}/calendar`, { method: 'PUT', token, body: request }),
  partnerUpdateRoomCalendarPrices: (roomId: string, request: RoomCalendarPrices, token: string) =>
    apiRequest<RoomCalendarDay[]>(`/api/partner/rooms/${encodeURIComponent(roomId)}/calendar/prices`, { method: 'PUT', token, body: request }),
  partnerCreateRoom: (accommodationId: string, data: unknown, token: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.partnerCreateRoom(accommodationId, data)
      : apiRequest<ManagementRoom>(`/api/partner/accommodations/${encodeURIComponent(accommodationId)}/rooms`, { method: 'POST', token, body: data }),
  partnerUpdateRoom: (accommodationId: string, roomId: string, data: unknown, token: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.partnerUpdateRoom(accommodationId, roomId, data)
      : apiRequest<ManagementRoom>(`/api/partner/accommodations/${encodeURIComponent(accommodationId)}/rooms/${encodeURIComponent(roomId)}`, { method: 'PUT', token, body: data }),
  partnerBooking: (id: string, token: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.partnerBooking(id)
      : apiRequest<ManagementBookingDetail>(`/api/partner/bookings/${encodeURIComponent(id)}`, { token }),
  partnerBookings: (token: string, page = 0, status?: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.partnerBookings(page, status)
      : apiRequest<ApiPage<ManagementBooking>>(`/api/partner/bookings?${new URLSearchParams({ page: String(page), size: '20', ...(status ? { status } : {}) }).toString()}`, { token }),
  partnerPayments: (token: string, page = 0, bookingId?: string) =>
    !apiEnabled && demoManagementApi
      ? demoManagementApi.partnerPayments(page)
      : apiRequest<ApiPage<ManagementPayment>>(`/api/partner/payments?${listQuery({ page, bookingId })}`, { token }),
};
