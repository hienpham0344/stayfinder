import React from 'react';
import { Pressable, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import { Heart } from '../../constants/icons';
import { stayImage } from '../../constants/stayCatalog';
import { COLORS } from '../../constants/tokens';
import type { ApiAccommodation } from '../../services/api';
import type { Stay } from '../../types/stay';
import { formatMoney } from '../../utils/frontendState';
import { formatVnd } from '../live/LiveUi';
import { HeartButton } from '../ui/HeartButton';

export type PropertyCardData = {
  id: string; title: string; location: string; price: string; hasPrice: boolean;
  image?: ImageSourcePropType; rating?: number; reviewCount?: number; stayTotal?: string;
};
export function liveCardData(stay: ApiAccommodation): PropertyCardData {
  const price = stay.matchedPrice ?? stay.basePrice;
  return { id: stay.id, title: stay.name, location: stay.address || '', price: price == null || stay.matchedPrice != null ? formatVnd(price) : `Từ ${formatVnd(price)}`,
    stayTotal: stay.stayTotal == null ? undefined : formatVnd(stay.stayTotal),
    hasPrice: price != null, image: stay.thumbnailUrl ? { uri: stay.thumbnailUrl } : undefined };
}
export function demoCardData(stay: Stay, horizontal: boolean): PropertyCardData {
  const city = `${stay.location.city}, ${stay.location.province}`;
  const location = horizontal ? (stay.distanceKm ? `Cách ${stay.distanceKm.toFixed(1)} km` : city)
    : (stay.cityArea?.match(/\(([^)]+)\)/)?.[1] ?? stay.cityArea ?? city);
  return { id: stay.id, title: stay.title, location, price: formatMoney(stay.pricePerNight), hasPrice: true,
    image: stayImage(stay), rating: stay.rating, reviewCount: stay.reviewCount };
}
export type FavoriteAction = { saved: boolean; disabled: boolean; onPress: () => void };
export function PropertyFavorite({ id, action, style }: { id: string; action?: FavoriteAction; style?: StyleProp<ViewStyle> }) {
  if (!action) return <HeartButton stayId={id} style={style} size={20} />;
  return <Pressable accessibilityRole="button" accessibilityLabel={action.saved ? "Bỏ lưu chỗ ở" : "Lưu chỗ ở"}
    accessibilityState={{ selected: action.saved, disabled: action.disabled }} hitSlop={6} style={style}
    disabled={action.disabled} onPress={(event) => { event.stopPropagation(); action.onPress(); }}>
    <Heart size={20} color={action.saved ? COLORS.accentRed : COLORS.textMuted} fill={action.saved ? COLORS.accentRed : 'none'} />
  </Pressable>;
}
