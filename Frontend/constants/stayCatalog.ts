import type { ImageSourcePropType } from 'react-native';
import type { Stay } from '../types/stay';
import { MOCK_STAYS } from './mockStays';

// Unified VND catalog for Offline Demo so Demo and Live modes share one consistent currency domain.
const baseStays: Stay[] = MOCK_STAYS.map((stay) => ({
  ...stay,
  pricePerNight: Math.round(stay.pricePerNight),
  cleaningFee: Math.round(stay.cleaningFee),
  serviceFee: Math.round(stay.serviceFee),
  amenities: [{ id: 'wifi', name: 'Wi-Fi', icon: 'Wifi' }, ...stay.amenities.filter((item) => item.id !== 'wifi')],
  roomTiers: stay.roomTiers?.length ? stay.roomTiers.map((room) => ({
    ...room,
    pricePerNight: Math.round(room.pricePerNight),
    originalPrice: room.originalPrice ? Math.round(room.originalPrice) : undefined,
  })) : [
    { id: `${stay.id}-standard`, name: 'Phòng Tiêu chuẩn', description: 'Phòng tiện nghi đầy đủ cho kỳ nghỉ thoải mái.', sizeSqm: 32, bedType: '1 Giường King', pricePerNight: Math.round(stay.pricePerNight), maxGuests: stay.maxGuests, availableCount: 4, includesBreakfast: true, cancellationPolicy: 'Hủy miễn phí trước ngày nhận phòng' },
  ],
  priceComparisons: stay.priceComparisons
    ?.filter((provider) => provider.providerName.toUpperCase() !== 'TRAVELOKA')
    .map((provider) => ({ ...provider, pricePerNight: Math.round(provider.pricePerNight), isBestValue: false })),
}));
const villa: Stay = {
  ...baseStays[0], id: 'villa-azure', title: 'Villa Azure Retreat', type: 'Villas', category: 'Beachfront',
  pricePerNight: 1_000_000, cleaningFee: 150_000, serviceFee: 100_000, rating: 4.9, reviewCount: 120,
  location: { city: 'Đà Nẵng', province: 'Việt Nam', address: 'Bán đảo Sơn Trà, Đà Nẵng' },
  description: 'Thức dậy bên tầm nhìn hướng biển Đông, thư giãn bên hồ bơi riêng và tận hưởng không gian biệt thự nghỉ dưỡng yên bình.',
  amenities: [{ id: 'wifi', name: 'Wi-Fi', icon: 'Wifi' }, { id: 'pool', name: 'Hồ bơi', icon: 'Waves' }, { id: 'breakfast', name: 'Bữa sáng', icon: 'Coffee' }, { id: 'ac', name: 'Điều hòa', icon: 'Wind' }],
  roomTiers: [
    { id: 'azure-deluxe', name: 'Deluxe Ocean View', description: 'Tầm nhìn hướng biển, ban công riêng và giường cỡ King.', sizeSqm: 42, bedType: '1 Giường King', pricePerNight: 1_000_000, maxGuests: 3, availableCount: 3, includesBreakfast: true, cancellationPolicy: 'Hủy miễn phí trước ngày nhận phòng' },
    { id: 'azure-suite', name: 'Premium Suite', description: 'Suite rộng rãi có khu bếp nhỏ và phòng khách riêng.', sizeSqm: 74, bedType: '1 Giường King, 1 Sofa', pricePerNight: 1_800_000, maxGuests: 4, availableCount: 2, includesBreakfast: true, cancellationPolicy: 'Hủy miễn phí trước ngày nhận phòng' },
  ],
  priceComparisons: [
    { providerName: 'Booking.com', pricePerNight: 1_090_000 },
    { providerName: 'Agoda', pricePerNight: 980_000, isBestValue: true },
    { providerName: 'StayFinder', pricePerNight: 1_000_000 },
  ],
};
const extras: Stay[] = [
  { ...villa, id: 'villa-amala-sanctuary', title: 'Villa Amala Sanctuary', pricePerNight: 1_450_000, rating: 4.96, location: { city: 'Phú Quốc', province: 'Kiên Giang', address: 'Bãi Trường, Phú Quốc, Kiên Giang' }, description: 'Biệt thự hồ bơi riêng bao quanh bởi vườn nhiệt đới xanh mát tại Phú Quốc.', roomTiers: villa.roomTiers!.map((room, index) => ({ ...room, id: `amala-${index}`, name: index ? 'Sanctuary Suite' : 'Pool Villa', pricePerNight: index ? 2_100_000 : 1_450_000 })), priceComparisons: [] },
  { ...villa, id: 'aurora-glass-cabin', title: 'Aurora Glass Cabin', type: 'Homestay', category: 'Mountain', pricePerNight: 1_850_000, rating: 4.85, location: { city: 'Sa Pa', province: 'Lào Cai', address: 'Thung lũng Mường Hoa, Sa Pa' }, description: 'Cabin kính ấm cúng ngắm trọn biển mây và núi non Tây Bắc.', roomTiers: [{ ...villa.roomTiers![0], id: 'aurora-cabin', name: 'Glass Cabin', pricePerNight: 1_850_000 }], priceComparisons: [] },
  { ...villa, id: 'le-marais-loft', title: 'Le Marais Heritage Loft', type: 'Homestay', category: 'Trending', pricePerNight: 1_200_000, rating: 4.92, location: { city: 'Hội An', province: 'Quảng Nam', address: 'Phố cổ Hội An, Quảng Nam' }, description: 'Căn hộ phong cách Đông Dương tràn ngập ánh sáng ngay trung tâm Hội An.', roomTiers: [{ ...villa.roomTiers![0], id: 'marais-loft', name: 'Heritage Loft', pricePerNight: 1_200_000 }], priceComparisons: [] },
];
export const STAY_CATALOG = [...baseStays, villa, ...extras];
export const findStay = (id?: string) => STAY_CATALOG.find((stay) => stay.id === id);
export const STAY_IMAGES: Record<string, ImageSourcePropType> = {
  'stay-alpine': require('../assets/figma/se121-parity/gallery/the-alpine-lodge.png'),
  'stay-desert': require('../assets/figma/se121-parity/home/recommended-desert.jpeg'),
  'stay-urban': require('../assets/figma/se121-parity/home/popular-urban.png'),
  'stay-ivy': require('../assets/figma/se121-parity/home/popular-ivy.png'),
  'villa-azure': require('../assets/figma/se121-parity/gallery/villa-photo-1.png'),
  'villa-amala-sanctuary': require('../assets/figma/se121-parity/wishlist/villa-amala-sanctuary.jpeg'),
  'aurora-glass-cabin': require('../assets/figma/se121-parity/wishlist/aurora-glass-cabin.jpeg'),
  'le-marais-loft': require('../assets/figma/se121-parity/wishlist/le-marais-loft.jpeg'),
};
const ROOM_IMAGES: Record<string, ImageSourcePropType> = {
  'azure-deluxe': require('../assets/figma/se121-parity/room-selection/deluxe-ocean-view.jpeg'),
  'azure-suite': require('../assets/figma/se121-parity/room-selection/premium-suite.jpeg'),
};
export const stayImage = (stay: Stay, tierId?: string): ImageSourcePropType =>
  (tierId && stay.roomTiers?.some((room) => room.id === tierId) ? ROOM_IMAGES[tierId] : undefined) ?? STAY_IMAGES[stay.id] ?? { uri: stay.images[0] };

const VILLA_GALLERY: ImageSourcePropType[] = [
  STAY_IMAGES['villa-azure'],
  require('../assets/figma/se121-parity/gallery/villa-photo-2.png'),
  require('../assets/figma/se121-parity/gallery/villa-photo-3.png'),
];

export const stayGallery = (stay: Stay): ImageSourcePropType[] =>
  stay.id === 'villa-azure' ? VILLA_GALLERY : [stayImage(stay)];
