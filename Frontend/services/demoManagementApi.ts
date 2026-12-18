import type {
  ApiPage,
  ApiPayment,
  CatalogOption,
  ManagementAccommodation,
  ManagementAccount,
  ManagementApplication,
  ManagementBooking,
  ManagementBookingDetail,
  ManagementPropertyDetail,
  ManagementReview,
  ManagementRoom,
  ManagementStatistics,
} from './api.ts';
import './demoAdminOpsApi.ts';

const PAGE_SIZE = 20;

const ACCOMMODATION_TYPES: CatalogOption[] = [
  { id: 'type-hotel', name: 'Khách sạn' },
  { id: 'type-resort', name: 'Resort nghỉ dưỡng' },
  { id: 'type-homestay', name: 'Homestay' },
  { id: 'type-villa', name: 'Biệt thự riêng' },
];

const ROOM_TYPES: CatalogOption[] = [
  { id: 'room-standard', name: 'Standard' },
  { id: 'room-deluxe', name: 'Deluxe' },
  { id: 'room-suite', name: 'Suite' },
  { id: 'room-villa', name: 'Villa hướng biển' },
];

let nextId = 100;
const makeId = (prefix: string) => `${prefix}-${++nextId}`;

const accounts: ManagementAccount[] = [
  { id: 'u-1', fullName: 'Nguyễn Minh Anh', email: 'partner@stayfinder.vn', phone: '0901234567', role: 'PARTNER', enabled: true, version: 1 },
  { id: 'u-2', fullName: 'Trần Quản Trị', email: 'admin@stayfinder.vn', phone: '0909888777', role: 'ADMIN', enabled: true, version: 1 },
  { id: 'u-3', fullName: 'Lê Hoàng Nam', email: 'nam.le@example.com', phone: '0912345678', role: 'CUSTOMER', enabled: true, version: 1 },
  { id: 'u-4', fullName: 'Phạm Thu Hà', email: 'ha.pham@example.com', phone: '0987654321', role: 'CUSTOMER', enabled: true, version: 1 },
  { id: 'u-5', fullName: 'Đặng Quốc Bảo', email: 'bao.dang@stayfinder.vn', phone: '0933445566', role: 'PARTNER', enabled: false, version: 2 },
];

const applications: ManagementApplication[] = [
  {
    id: 'app-1',
    userId: 'u-3',
    businessName: 'Dalat Pine Valley Homestay',
    description: 'Chuỗi 12 căn homestay gỗ thông tại Phường 10, Đà Lạt, có đầy đủ giấy phép kinh doanh lưu trú.',
    status: 'PENDING',
    reason: null,
    reviewedBy: null,
    createdAt: '2026-11-28T08:30:00Z',
    reviewedAt: null,
    version: 1,
  },
  {
    id: 'app-2',
    userId: 'u-4',
    businessName: 'Phú Quốc Sunset Boutique Resort',
    description: 'Khu nghỉ dưỡng 24 phòng hướng biển Bãi Trường, Phú Quốc, đạt tiêu chuẩn 4 sao.',
    status: 'PENDING',
    reason: null,
    reviewedBy: null,
    createdAt: '2026-11-29T04:15:00Z',
    reviewedAt: null,
    version: 1,
  },
];

const accommodations: ManagementAccommodation[] = [
  {
    id: 'acc-1',
    partnerId: 'u-1',
    typeId: 'type-resort',
    name: 'StayFinder Oceanfront Resort Đà Nẵng',
    address: '88 Võ Nguyên Giáp, Ngũ Hành Sơn, Đà Nẵng',
    description: 'Resort ven biển Mỹ Khê với hồ bơi vô cực, nhà hàng hải sản và spa tiêu chuẩn 5 sao.',
    latitude: 16.0544,
    longitude: 108.2468,
    basePrice: 2450000,
    status: 'ACTIVE',
    createdAt: '2026-10-12T03:00:00Z',
    version: 2,
  },
  {
    id: 'acc-2',
    partnerId: 'u-1',
    typeId: 'type-hotel',
    name: 'Emerald Boutique Hotel Hội An',
    address: '24 Trần Hưng Đạo, TP. Hội An, Quảng Nam',
    description: 'Khách sạn boutique phong cách Đông Dương cách Phố cổ 5 phút đi bộ.',
    latitude: 15.8801,
    longitude: 108.338,
    basePrice: 1350000,
    status: 'ACTIVE',
    createdAt: '2026-10-20T09:15:00Z',
    version: 1,
  },
  {
    id: 'acc-3',
    partnerId: 'u-1',
    typeId: 'type-villa',
    name: 'Sơn Trà Cliffside Villa',
    address: 'Bán đảo Sơn Trà, Sơn Trà, Đà Nẵng',
    description: 'Biệt thự 4 phòng ngủ có hồ bơi riêng nhìn toàn cảnh vịnh Đà Nẵng.',
    latitude: 16.1105,
    longitude: 108.2772,
    basePrice: 5200000,
    status: 'PENDING',
    createdAt: '2026-11-28T11:20:00Z',
    version: 1,
  },
];

const rooms: ManagementRoom[] = [
  {
    id: 'rm-1',
    accommodationId: 'acc-1',
    roomTypeId: 'room-deluxe',
    name: 'Deluxe Hướng Biển Ban Công',
    description: 'Diện tích 42m², 1 giường King, bao gồm bữa sáng buffet.',
    price: 2450000,
    capacity: 2,
    status: 'AVAILABLE',
    createdAt: '2026-10-12T03:30:00Z',
    version: 1,
  },
  {
    id: 'rm-2',
    accommodationId: 'acc-1',
    roomTypeId: 'room-suite',
    name: 'Oceanfront Family Suite',
    description: 'Diện tích 78m², 2 phòng ngủ riêng biệt, bồn tắm hướng biển.',
    price: 4100000,
    capacity: 4,
    status: 'AVAILABLE',
    createdAt: '2026-10-12T03:45:00Z',
    version: 1,
  },
  {
    id: 'rm-3',
    accommodationId: 'acc-2',
    roomTypeId: 'room-standard',
    name: 'Heritage Superior Twin',
    description: 'Diện tích 30m², 2 giường đơn, ban công nhìn ra khu vườn.',
    price: 1350000,
    capacity: 2,
    status: 'AVAILABLE',
    createdAt: '2026-10-20T09:30:00Z',
    version: 1,
  },
  {
    id: 'rm-4',
    accommodationId: 'acc-2',
    roomTypeId: 'room-suite',
    name: 'Indochine Junior Suite',
    description: 'Diện tích 52m², phòng khách tách biệt và trà chiều miễn phí.',
    price: 2200000,
    capacity: 3,
    status: 'MAINTENANCE',
    createdAt: '2026-10-22T07:00:00Z',
    version: 2,
  },
  {
    id: 'rm-5',
    accommodationId: 'acc-3',
    roomTypeId: 'room-villa',
    name: 'Villa Toàn Cảnh 4 Phòng Ngủ',
    description: 'Hồ bơi riêng, bếp đầy đủ tiện nghi và quản gia riêng.',
    price: 5200000,
    capacity: 8,
    status: 'AVAILABLE',
    createdAt: '2026-11-28T11:30:00Z',
    version: 1,
  },
];

const bookingDetailsMap = new Map<string, ManagementBookingDetail>([
  [
    'bk-1001',
    {
      booking: {
        id: 'bk-1001',
        userId: 'u-3',
        subtotal: 4900000,
        discountAmount: 300000,
        totalPrice: 4600000,
        status: 'COMPLETED',
        createdAt: '2026-11-10T06:20:00Z',
        expiresAt: null,
        cancellationReason: null,
      },
      details: [
        {
          id: 'bkd-1',
          accommodationId: 'acc-1',
          accommodationName: 'StayFinder Oceanfront Resort Đà Nẵng',
          roomId: 'rm-1',
          roomName: 'Deluxe Hướng Biển Ban Công',
          checkIn: '2026-11-15',
          checkOut: '2026-11-17',
          quantity: 1,
          guests: 2,
          subtotal: 4900000,
        },
      ],
    },
  ],
  [
    'bk-1002',
    {
      booking: {
        id: 'bk-1002',
        userId: 'u-4',
        subtotal: 8200000,
        discountAmount: 0,
        totalPrice: 8200000,
        status: 'CONFIRMED',
        createdAt: '2026-11-26T10:05:00Z',
        expiresAt: null,
        cancellationReason: null,
      },
      details: [
        {
          id: 'bkd-2',
          accommodationId: 'acc-1',
          accommodationName: 'StayFinder Oceanfront Resort Đà Nẵng',
          roomId: 'rm-2',
          roomName: 'Oceanfront Family Suite',
          checkIn: '2026-12-08',
          checkOut: '2026-12-10',
          quantity: 1,
          guests: 4,
          subtotal: 8200000,
        },
      ],
    },
  ],
  [
    'bk-1003',
    {
      booking: {
        id: 'bk-1003',
        userId: 'u-3',
        subtotal: 2700000,
        discountAmount: 200000,
        totalPrice: 2500000,
        status: 'PENDING',
        createdAt: '2026-11-29T02:40:00Z',
        expiresAt: '2026-12-04T02:40:00Z',
        cancellationReason: null,
      },
      details: [
        {
          id: 'bkd-3',
          accommodationId: 'acc-2',
          accommodationName: 'Emerald Boutique Hotel Hội An',
          roomId: 'rm-3',
          roomName: 'Heritage Superior Twin',
          checkIn: '2026-12-12',
          checkOut: '2026-12-14',
          quantity: 1,
          guests: 2,
          subtotal: 2700000,
        },
      ],
    },
  ],
  [
    'bk-1004',
    {
      booking: {
        id: 'bk-1004',
        userId: 'u-4',
        subtotal: 2200000,
        discountAmount: 0,
        totalPrice: 2200000,
        status: 'CANCELLED',
        createdAt: '2026-11-18T14:10:00Z',
        expiresAt: null,
        cancellationReason: 'Khách thay đổi lịch trình công tác.',
      },
      details: [
        {
          id: 'bkd-4',
          accommodationId: 'acc-2',
          accommodationName: 'Emerald Boutique Hotel Hội An',
          roomId: 'rm-4',
          roomName: 'Indochine Junior Suite',
          checkIn: '2026-11-22',
          checkOut: '2026-11-23',
          quantity: 1,
          guests: 2,
          subtotal: 2200000,
        },
      ],
    },
  ],
]);

const reviews: ManagementReview[] = [
  {
    id: 'rev-1',
    userId: 'u-3',
    bookingId: 'bk-1001',
    accommodationId: 'acc-1',
    rating: 5,
    comment: 'Phòng sạch đẹp, view biển Mỹ Khê rất chill, nhân viên lễ tân hỗ trợ nhận phòng sớm cực kỳ nhiệt tình.',
    createdAt: '2026-11-18T07:00:00Z',
    hidden: false,
    version: 1,
  },
  {
    id: 'rev-2',
    userId: 'u-4',
    bookingId: 'bk-1002',
    accommodationId: 'acc-2',
    rating: 4,
    comment: 'Vị trí gần phố cổ Hội An rất tiện đi dạo buổi tối, bữa sáng ngon nhưng wifi tầng 3 hơi chậm giờ cao điểm.',
    createdAt: '2026-11-24T09:30:00Z',
    hidden: false,
    version: 1,
  },
  {
    id: 'rev-3',
    userId: 'u-3',
    bookingId: 'bk-1004',
    accommodationId: 'acc-2',
    rating: 2,
    comment: 'Đánh giá chứa nội dung quảng cáo không liên quan — đã tạm ẩn để kiểm duyệt.',
    createdAt: '2026-11-25T15:10:00Z',
    hidden: true,
    version: 2,
  },
];

const payments: ApiPayment[] = [
  {
    id: 'pay-1',
    bookingId: 'bk-1001',
    amount: 4600000,
    status: 'SUCCESS',
    paymentCode: 'SF-SEPAY-1001',
    transactionId: 'TXN-20261110-1001',
    createdAt: '2026-11-10T06:25:00Z',
    receivingAccountNumber: '190388889999',
  },
  {
    id: 'pay-2',
    bookingId: 'bk-1002',
    amount: 8200000,
    status: 'SUCCESS',
    paymentCode: 'SF-SEPAY-1002',
    transactionId: 'TXN-20261126-1002',
    createdAt: '2026-11-26T10:12:00Z',
    receivingAccountNumber: '190388889999',
  },
];

function paginate<T>(items: T[], page = 0): ApiPage<T> {
  const safePage = Math.max(0, page);
  const start = safePage * PAGE_SIZE;
  return {
    content: items.slice(start, start + PAGE_SIZE).map((item) => ({ ...item })),
    totalPages: items.length === 0 ? 0 : Math.ceil(items.length / PAGE_SIZE),
    number: safePage,
    totalElements: items.length,
    size: PAGE_SIZE,
    first: safePage === 0,
    last: items.length === 0 || (safePage + 1) * PAGE_SIZE >= items.length,
  };
}

function computeStatistics(multiplier = 1): ManagementStatistics {
  const all = Array.from(bookingDetailsMap.values()).map((entry) => entry.booking);
  const totalBookings = all.length * multiplier;
  const pendingBookings = all.filter((b) => b.status === 'PENDING').length * multiplier;
  const cancelledBookings = all.filter((b) => b.status === 'CANCELLED').length * multiplier;
  const completedBookings = all.filter((b) => b.status === 'COMPLETED').length * multiplier;
  const receivedRevenue = all
    .filter((b) => b.status === 'COMPLETED' || b.status === 'CONFIRMED')
    .reduce((sum, b) => sum + b.totalPrice, 0) * multiplier;
  return { totalBookings, pendingBookings, cancelledBookings, completedBookings, receivedRevenue };
}

export const demoManagementApi = {
  // Admin demo APIs
  async adminStatistics(): Promise<ManagementStatistics> {
    return computeStatistics(1);
  },
  async adminUsers(page = 0, role?: string): Promise<ApiPage<ManagementAccount>> {
    const filtered = role ? accounts.filter((item) => item.role === role) : accounts;
    return paginate(filtered, page);
  },
  async adminUpdateUser(id: string, request: { role: string; enabled: boolean; reason: string; version: number }): Promise<ManagementAccount> {
    const target = accounts.find((item) => item.id === id);
    if (!target) throw new Error('Không tìm thấy tài khoản.');
    target.role = request.role as ManagementAccount['role'];
    target.enabled = request.enabled;
    target.version += 1;
    return { ...target };
  },
  async adminApplications(page = 0, status?: string): Promise<ApiPage<ManagementApplication>> {
    const filtered = status ? applications.filter((item) => item.status === status) : applications;
    return paginate(filtered, page);
  },
  async adminDecideApplication(id: string, decision: { approved: boolean; reason: string; version: number }): Promise<ManagementApplication> {
    const target = applications.find((item) => item.id === id);
    if (!target) throw new Error('Không tìm thấy hồ sơ đối tác.');
    target.status = decision.approved ? 'APPROVED' : 'REJECTED';
    target.reason = decision.reason || null;
    target.reviewedBy = 'demo-admin-1';
    target.reviewedAt = new Date().toISOString();
    target.version += 1;
    return { ...target };
  },
  async adminAccommodations(page = 0, status?: string): Promise<ApiPage<ManagementAccommodation>> {
    const filtered = status ? accommodations.filter((item) => item.status === status) : accommodations;
    return paginate(filtered, page);
  },
  async adminAccommodationDetail(id: string): Promise<ManagementPropertyDetail> {
    const target = accommodations.find((item) => item.id === id);
    if (!target) throw new Error('Không tìm thấy chỗ nghỉ.');
    return {
      accommodation: { ...target },
      imageUrls: [
        'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1200&q=80',
      ],
      featureIds: ['wifi', 'pool', 'breakfast'],
    };
  },
  async adminAccommodationRooms(id: string, page = 0): Promise<ApiPage<ManagementRoom>> {
    const filtered = rooms.filter((item) => item.accommodationId === id);
    return paginate(filtered, page);
  },
  async adminModerateAccommodation(id: string, request: { status: string; reason: string; version: number }): Promise<ManagementAccommodation> {
    const target = accommodations.find((item) => item.id === id);
    if (!target) throw new Error('Không tìm thấy chỗ nghỉ.');
    target.status = request.status as ManagementAccommodation['status'];
    target.version += 1;
    return { ...target };
  },
  async adminReviews(page = 0, hidden?: boolean): Promise<ApiPage<ManagementReview>> {
    const filtered = hidden === undefined ? reviews : reviews.filter((item) => item.hidden === hidden);
    return paginate(filtered, page);
  },
  async adminModerateReview(id: string, request: { hidden: boolean; reason: string; version: number }): Promise<ManagementReview> {
    const target = reviews.find((item) => item.id === id);
    if (!target) throw new Error('Không tìm thấy đánh giá.');
    target.hidden = request.hidden;
    target.version += 1;
    return { ...target };
  },

  // Partner demo APIs
  async partnerStatistics(): Promise<ManagementStatistics> {
    return computeStatistics(1);
  },
  async partnerAccommodations(page = 0, status?: string): Promise<ApiPage<ManagementAccommodation>> {
    const filtered = status ? accommodations.filter((item) => item.status === status) : accommodations;
    return paginate(filtered, page);
  },
  async partnerCatalogOptions(): Promise<{ accommodationTypes: CatalogOption[]; roomTypes: CatalogOption[] }> {
    return {
      accommodationTypes: ACCOMMODATION_TYPES.map((item) => ({ ...item })),
      roomTypes: ROOM_TYPES.map((item) => ({ ...item })),
    };
  },
  async partnerCreateAccommodation(data: unknown): Promise<{ accommodation: ManagementAccommodation; imageUrls: string[]; featureIds: string[] }> {
    const body = (data ?? {}) as {
      name?: string;
      address?: string;
      description?: string | null;
      typeId?: string | null;
      basePrice?: number;
      imageUrls?: string[];
      featureIds?: string[];
    };
    const created: ManagementAccommodation = {
      id: makeId('acc'),
      partnerId: 'u-1',
      typeId: body.typeId ?? 'type-hotel',
      name: body.name?.trim() || 'Chỗ nghỉ mới (Demo)',
      address: body.address?.trim() || 'Đà Nẵng, Việt Nam',
      description: body.description ?? null,
      latitude: null,
      longitude: null,
      basePrice: Number(body.basePrice) || 1500000,
      status: 'PENDING',
      createdAt: new Date().toISOString(),
      version: 1,
    };
    accommodations.unshift(created);
    return {
      accommodation: { ...created },
      imageUrls: body.imageUrls ?? [],
      featureIds: body.featureIds ?? [],
    };
  },
  async partnerRooms(accommodationId: string, page = 0): Promise<ApiPage<ManagementRoom>> {
    const filtered = rooms.filter((item) => item.accommodationId === accommodationId);
    return paginate(filtered, page);
  },
  async partnerCreateRoom(accommodationId: string, data: unknown): Promise<ManagementRoom> {
    const body = (data ?? {}) as {
      name?: string;
      description?: string | null;
      roomTypeId?: string | null;
      price?: number;
      capacity?: number;
      status?: ManagementRoom['status'];
    };
    const created: ManagementRoom = {
      id: makeId('rm'),
      accommodationId,
      roomTypeId: body.roomTypeId ?? 'room-standard',
      name: body.name?.trim() || 'Phòng mới (Demo)',
      description: body.description ?? null,
      price: Number(body.price) || 1200000,
      capacity: Number(body.capacity) || 2,
      status: body.status ?? 'AVAILABLE',
      createdAt: new Date().toISOString(),
      version: 1,
    };
    rooms.unshift(created);
    return { ...created };
  },
  async partnerUpdateRoom(accommodationId: string, roomId: string, data: unknown): Promise<ManagementRoom> {
    const target = rooms.find((item) => item.accommodationId === accommodationId && item.id === roomId);
    if (!target) throw new Error('Không tìm thấy phòng.');
    const body = (data ?? {}) as {
      name?: string;
      description?: string | null;
      roomTypeId?: string | null;
      price?: number;
      capacity?: number;
      status?: ManagementRoom['status'];
    };
    if (body.name !== undefined) target.name = body.name;
    if (body.description !== undefined) target.description = body.description;
    if (body.roomTypeId !== undefined) target.roomTypeId = body.roomTypeId;
    if (body.price !== undefined) target.price = Number(body.price);
    if (body.capacity !== undefined) target.capacity = Number(body.capacity);
    if (body.status !== undefined) target.status = body.status;
    target.version += 1;
    return { ...target };
  },
  async partnerBooking(id: string): Promise<ManagementBookingDetail> {
    const detail = bookingDetailsMap.get(id);
    if (!detail) throw new Error('Không tìm thấy đơn đặt phòng.');
    return {
      booking: { ...detail.booking },
      details: detail.details.map((item) => ({ ...item })),
    };
  },
  async partnerBookings(page = 0, status?: string): Promise<ApiPage<ManagementBooking>> {
    const all = Array.from(bookingDetailsMap.values()).map((entry) => entry.booking);
    const filtered = status ? all.filter((item) => item.status === status) : all;
    return paginate(filtered, page);
  },
  async partnerPayments(page = 0): Promise<ApiPage<ApiPayment>> {
    return paginate(payments, page);
  },
  async adminBookings(page = 0, status?: string, userId?: string): Promise<ApiPage<ManagementBooking>> {
    const all = Array.from(bookingDetailsMap.values()).map((entry) => entry.booking);
    const filtered = all.filter((item) => (!status || item.status === status) && (!userId || item.userId === userId));
    return paginate(filtered, page);
  },
  async adminPayments(page = 0, status?: string, bookingId?: string): Promise<ApiPage<ApiPayment>> {
    const filtered = payments.filter((item) => (!status || item.status === status) && (!bookingId || item.bookingId === bookingId));
    return paginate(filtered, page);
  },
};
