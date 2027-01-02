import { AppText as Text } from '../ui/AppText';
import { StayImage } from '../ui/StayImage';
import { PropertyFavorite, type FavoriteAction, type PropertyCardData } from './PropertyCardData';
import { useUserWindowDimensions } from '../ui/useUserWindowDimensions';
import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Star } from '../../constants/icons';
import { COLORS, RADII, TYPOGRAPHY } from '../../constants/tokens';

interface PropertyCardVerticalProps {
  stay: PropertyCardData;
  favorite?: FavoriteAction;
  onPress?: () => void;
}

export const PropertyCardVertical: React.FC<PropertyCardVerticalProps> = ({
  stay,
  onPress,
  favorite,
}) => {
  const { width, fontScale } = useUserWindowDimensions();
  const stacked = fontScale > 1.3;
  const isCompact = width <= 340;

  return (
    <View style={styles.card}>
    <TouchableOpacity
      dataSet={{ interactive: 'card' }}
      activeOpacity={0.88}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={stay.title}
      style={[styles.cardTap, stacked && styles.stackedTap]}
    >
      {/* Thumbnail Left */}
      <View style={[styles.imageContainer, isCompact && styles.compactImage, stacked && styles.stackedImage]}>
        <StayImage source={stay.image} style={styles.image} accessibilityLabel={stay.title} />
      </View>

      {/* Info Right */}
      <View style={styles.content}>
        <View style={styles.headerRow}>
          <Text style={styles.title} numberOfLines={stacked ? undefined : 2}>
            {stay.title}
          </Text>

        </View>

        {!!stay.location && <View style={styles.locationRow}>
          <Text style={styles.locationText} numberOfLines={1}>
            {stay.location}
          </Text>
        </View>}

        {stay.rating != null && <View style={styles.ratingRow}>
          <Star size={12} color={COLORS.starGold} fill={COLORS.starGold} />
          <Text style={styles.ratingText}>{stay.rating.toFixed(1)}</Text>
          <Text style={styles.reviewText} numberOfLines={1}>({stay.reviewCount} đánh giá)</Text>
        </View>}

        <View style={styles.priceRow}>
          <Text style={[styles.priceText, isCompact && styles.priceTextCompact]}>{stay.price}</Text>
          {stay.hasPrice && <Text style={[styles.perNightText, isCompact && styles.perNightTextCompact]}>{stay.stayTotal ? 'TB / đêm' : '/ đêm'}</Text>}
        </View>
        {!!stay.stayTotal && <Text style={styles.perNightText}>Tổng · {stay.stayTotal}</Text>}
      </View>
    </TouchableOpacity>
    <PropertyFavorite id={stay.id} style={styles.wishlistBtn} action={favorite} />
    </View>
  );
};

const styles = StyleSheet.create({
  stackedTap: { flexDirection: 'column', alignItems: 'stretch', gap: 12 },
  stackedImage: { width: '100%', height: 156 },
  card: {
    width: '100%',
    minHeight: 124,
    padding: 12,
    borderRadius: RADII.md,
    backgroundColor: COLORS.bgSurface,
    marginBottom: 10,
    alignItems: 'center',
  },
  cardTap: { width: '100%', flexDirection: 'row', alignItems: 'flex-start' },
  imageContainer: {
    width: 100,
    height: 100,
    borderRadius: RADII.md,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: COLORS.bgSecondary,
  },
  compactImage: { width: 80, height: 100 },
  image: {
    width: '100%',
    height: '100%',
  },
  imageFallback: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: COLORS.bgSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    minWidth: 0,
    marginLeft: 12,
    justifyContent: 'flex-start',
    minHeight: 100,
    gap: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 32,
  },
  title: {
    fontFamily: TYPOGRAPHY.families.semibold,
    fontSize: TYPOGRAPHY.sizes.md,
    lineHeight: TYPOGRAPHY.lineHeights.md,
    color: COLORS.dark,
    flex: 1,
  },
  wishlistBtn: {
    position: 'absolute',
    right: 2,
    top: 10,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  locationText: {
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: TYPOGRAPHY.sizes.xs,
    lineHeight: TYPOGRAPHY.lineHeights.sm,
    color: COLORS.textMuted,
    flex: 1,
  },
  ratingRow: {
    minHeight: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  ratingText: {
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: TYPOGRAPHY.sizes.md,
    lineHeight: TYPOGRAPHY.lineHeights.md,
    color: COLORS.dark,
  },
  reviewText: {
    flexShrink: 1,
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: TYPOGRAPHY.sizes.md,
    lineHeight: TYPOGRAPHY.lineHeights.md,
    color: COLORS.textMuted,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    columnGap: 4,
    marginTop: 4,
  },
  priceText: {
    fontFamily: TYPOGRAPHY.families.bold,
    fontSize: 18,
    flexShrink: 1,
    lineHeight: TYPOGRAPHY.lineHeights.md,
    color: COLORS.dark,
  },
  priceTextCompact: {
    fontSize: TYPOGRAPHY.sizes.md,
    lineHeight: TYPOGRAPHY.lineHeights.md,
  },
  perNightText: {
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: TYPOGRAPHY.sizes.xs,
    lineHeight: TYPOGRAPHY.lineHeights.sm,
    color: COLORS.textMuted,
  },
  perNightTextCompact: {
    fontSize: 12,
    lineHeight: 18,
  },
});
