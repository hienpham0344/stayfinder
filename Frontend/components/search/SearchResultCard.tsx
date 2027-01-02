import { AppText as Text } from '../ui/AppText';
import { StayImage } from '../ui/StayImage';
import { stayImage } from '../../constants/stayCatalog';
import { formatMoney } from '../../utils/frontendState';
import { useUserWindowDimensions } from '../ui/useUserWindowDimensions';
import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Building, Car, CheckCircle2, Coffee, Flame, Star, Tv, Umbrella, Waves, Wifi, Wind } from '../../constants/icons';
import { router } from 'expo-router';
import { liveCardData } from '../home/PropertyCardData';
import type { ApiAccommodation } from '../../services/api';
import { Stay } from '../../types/stay';
import { COLORS, RADII, TYPOGRAPHY } from '../../constants/tokens';
import { Se121SharedAsset } from '../ui/Se121SharedAssets';

type SearchResultCardProps = ({ stay: Stay; accommodation?: never } | { stay?: never; accommodation: ApiAccommodation }) & {
  presentation?: 'figma-search';
  figmaProperty?: 'villa' | 'colline' | 'terracotta';
  previewPressed?: boolean;
  onPress?: () => void;
}

const AMENITY_ICONS: Record<string, typeof Wifi> = { Wifi, Flame, Car, Waves, Umbrella, Coffee, Wind, Tv, Building };
const FIGMA_CARDS = {
  villa: {
    title: 'Villa Azure Retreat', location: 'Sơn Trà, Đà Nẵng', price: 1_000_000, rating: 4.9,
    image: require('../../assets/figma/se121-parity/search/villa-azure-result-282-1114.png'),
    amenityImages: [
      { source: require('../../assets/figma/se121-parity/search/amenity-wifi-282-1126.png'), width: 18, height: 12.75 },
      { source: require('../../assets/figma/se121-parity/search/amenity-pool-282-1128.png'), width: 15, height: 13.5 },
      { source: require('../../assets/figma/se121-parity/search/amenity-breakfast-282-1130.png'), width: 13.5, height: 13.5 },
    ],
    ratingAtTop: false, badge: 'Giá mẫu',
  },
  colline: {
    title: 'Colline Hotel', location: 'Trung tâm Đà Lạt', price: 850_000, rating: 4.5,
    image: require('../../assets/figma/se121-parity/search/colline-result-282-1170.png'),
    amenityImages: [
      { source: require('../../assets/figma/se121-parity/search/amenity-wifi-282-1126.png'), width: 18, height: 12.75 },
      { source: require('../../assets/figma/se121-parity/search/amenity-colline-282-1187.png'), width: 14.85, height: 14.85 },
    ],
    ratingAtTop: true, badge: null,
  },
  terracotta: {
    title: 'Terracotta', location: 'Resort · Hồ Tuyền Lâm', price: 2_100_000, rating: 4.9,
    image: require('../../assets/figma/se121-parity/search/terracotta-result-282-1218.png'),
    amenityImages: [
      { source: require('../../assets/figma/se121-parity/search/amenity-wifi-282-1126.png'), width: 18, height: 12.75 },
      { source: require('../../assets/figma/se121-parity/search/amenity-pool-282-1128.png'), width: 15, height: 13.5 },
      { source: require('../../assets/figma/se121-parity/search/amenity-terracotta-282-1237.png'), width: 15, height: 15 },
    ],
    ratingAtTop: true, badge: null,
  },
} as const;

function SearchResultCardView({ stay, accommodation, presentation, figmaProperty = 'villa', previewPressed = false, onPress }: SearchResultCardProps) {
  const { width, fontScale } = useUserWindowDimensions();
  const compact = width < 360;
  const stacked = compact || fontScale > 1.3;
  const figmaSearch = presentation === 'figma-search';
  const figmaCard = figmaSearch ? FIGMA_CARDS[figmaProperty] : null;
  const ratingAtTop = figmaCard?.ratingAtTop ?? false;
  const apiCard = accommodation ? liveCardData(accommodation) : undefined;
  const score = figmaCard?.rating ?? stay?.rating;
  const rating = score == null ? null : <View style={styles.rating}><Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/result-rating-star.svg')} width={11.6667} height={11.0833} nativeFallback={<Star size={11.6667} fill={COLORS.primary} color={COLORS.primary} />} /><Text style={styles.ratingText}>{score.toFixed(1)}</Text></View>;
  const displayTitle = figmaCard?.title ?? stay?.title ?? apiCard?.title;

  const amenities = stay?.amenities ?? [];
  const image = figmaCard?.image ?? (stay ? stayImage(stay) : apiCard?.image);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Xem ${displayTitle}`}
      onPress={onPress ?? (stay ? () => router.push(`/room/${stay.id}` as never) : undefined)}
      style={({ pressed }) => [styles.card, (pressed || previewPressed) && styles.cardPressed]}
    >
      <View style={[styles.surface, stacked && styles.stackedSurface]}>
      <View style={[styles.imageWrap, stacked && styles.stackedImage]}>
        <StayImage source={image} style={styles.image} accessibilityLabel={displayTitle} />
        {(figmaCard?.badge || (!figmaSearch && stay?.isFeatured)) && <View style={styles.badge}><Text style={styles.badgeText}>{figmaCard?.badge ?? 'Nổi bật'}</Text></View>}
      </View>
      <View style={styles.content}>
        <View style={styles.heading}>
          <View style={styles.titleRow}><Text numberOfLines={fontScale > 1.3 ? undefined : 2} style={[styles.title, compact && !figmaSearch && styles.compactTitle, compact && figmaSearch && styles.compactFigmaTitle]}>{displayTitle}</Text>{ratingAtTop && rating}</View>
          <Text numberOfLines={1} style={[styles.location, compact && figmaProperty === 'terracotta' && figmaSearch && styles.compactTerracottaLocation]}>{figmaCard?.location ?? stay?.location.city ?? apiCard?.location}</Text>
        </View>
        {(!!figmaCard || amenities.length > 0) && <View style={styles.amenities} accessibilityRole="image" accessibilityLabel={figmaCard ? "Tiện ích" : amenities.map((amenity) => amenity.name).join(', ')}>
          {figmaCard ? figmaCard.amenityImages.map((icon, index) => <Image key={index} source={icon.source} style={{ width: icon.width, height: icon.height }} />) : amenities.map((amenity) => { const Icon = AMENITY_ICONS[amenity.icon] || CheckCircle2; return <Icon key={amenity.id} size={16} color={COLORS.textMuted} />; })}
        </View>}
        <View style={styles.footer}>
          {!ratingAtTop && rating}
          <View style={[styles.price, compact && styles.compactPrice]}><Text style={[styles.priceText, compact && styles.compactPriceText]}>{figmaCard ? formatMoney(figmaCard.price) : stay ? formatMoney(stay.pricePerNight) : apiCard?.price}</Text>{(stay || apiCard?.hasPrice || !!figmaCard) && <Text numberOfLines={1} style={[styles.night, compact && styles.compactNight]}>{accommodation?.stayTotal != null ? "TB / đêm" : "/ đêm"}</Text>}</View>
        </View>
        {!!apiCard?.stayTotal && <Text style={styles.night}>Tổng kỳ nghỉ · {apiCard.stayTotal}</Text>}
      </View>
      </View>
    </Pressable>
  );
}

export const SearchResultCard = React.memo(SearchResultCardView);

const styles = StyleSheet.create({
  stackedSurface: { flexDirection: 'column' },
  stackedImage: { flexBasis: 'auto', maxWidth: '100%', width: '100%', height: 144 },
  card: { minHeight: 140, marginBottom: 18, backgroundColor: COLORS.bgSurface, borderRadius: 12, borderWidth: 1, borderColor: COLORS.borderLight, overflow: 'hidden' },
  surface: { minHeight: 140, flexDirection: 'row', borderRadius: 12, overflow: 'hidden' },
  cardPressed: { opacity: 0.94 },
  imageWrap: { flexBasis: '33.333%', maxWidth: 120, position: 'relative', backgroundColor: COLORS.bgSecondary,  overflow: 'hidden' },
  image: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  imageFallback: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: COLORS.bgSecondary, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 8, left: 8, borderRadius: RADII.full, backgroundColor: COLORS.primary, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 18 },
  content: { flex: 1, minWidth: 0, padding: 12, justifyContent: 'space-between', gap: 10 },
  title: { flex: 1, minWidth: 0, color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 18, lineHeight: 25 },
  compactTitle: { fontSize: 16, lineHeight: 24 },
  compactFigmaTitle: { fontSize: 16, lineHeight: 24 },
  heading: { gap: 4, width: '100%' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 4 },
  location: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  compactTerracottaLocation: { fontSize: 12, lineHeight: 18 },
  amenities: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingTop: 4 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 3.99 },
  ratingText: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  price: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'flex-end', columnGap: 4 },
  priceText: { color: COLORS.actionTeal, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 18, lineHeight: 26, flexShrink: 1 },
  night: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 18 },
  compactPrice: { flexDirection: 'column', alignItems: 'flex-end' },
  compactPriceText: { fontSize: 16, lineHeight: 24 },
  compactNight: { fontSize: 12, lineHeight: 18 },
});
