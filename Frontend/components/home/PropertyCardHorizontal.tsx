import { StayImage } from '../ui/StayImage';
import { PropertyFavorite, type FavoriteAction, type PropertyCardData } from './PropertyCardData';
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Star, MapPin } from '../../constants/icons';
import { COLORS, RADII, TYPOGRAPHY } from '../../constants/tokens';

interface PropertyCardHorizontalProps {
  stay: PropertyCardData;
  favorite?: FavoriteAction;
  onPress?: () => void;
  imageCrop?: 'figma-desert';
}

export const PropertyCardHorizontal: React.FC<PropertyCardHorizontalProps> = ({
  stay,
  onPress,
  favorite,
  imageCrop,
}) => {

  return (
    <View style={styles.card}>
    <TouchableOpacity
      dataSet={{ interactive: 'card' }}
      activeOpacity={0.88}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={stay.title}
      style={styles.cardTap}
    >
      {/* Image Banner */}
      <View style={styles.imageContainer}>
        <StayImage source={stay.image} style={[styles.image, imageCrop === 'figma-desert' && styles.figmaDesertImage]} accessibilityLabel={stay.title} />

      </View>

      {/* Card Info */}
      <View style={styles.content}>
        <View style={styles.contentHeader}>
          <Text style={styles.title} numberOfLines={1}>
            {stay.title}
          </Text>
          {stay.rating != null && <View style={styles.ratingBadge}>
            <Star size={12} color={COLORS.starGold} fill={COLORS.starGold} />
            <Text style={styles.ratingText}>{stay.rating.toFixed(1)}</Text>
          </View>}
        </View>

        {!!stay.location && <View style={styles.locationRow}>
          <MapPin size={13} color={COLORS.textMuted} />
          <Text style={styles.locationText} numberOfLines={1}>
            {stay.location}
          </Text>
        </View>}

        <View style={styles.footerRow}>
          <View style={styles.priceContainer}>
            <Text style={styles.priceText}>{stay.price}</Text>
            {stay.hasPrice && <Text style={styles.perNightText}>/night</Text>}
          </View>
        </View>
      </View>
    </TouchableOpacity>
    <PropertyFavorite id={stay.id} style={styles.wishlistBtn} action={favorite} />
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    width: 188,
    height: 250,
    padding: 0,
    borderRadius: RADII.xl,
    backgroundColor: COLORS.bgSurface,
    overflow: 'hidden',
  },
  cardTap: { flex: 1 },
  imageContainer: {
    width: '100%',
    height: 132,
    marginBottom: 0,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: COLORS.bgSecondary,
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  // Node 13:1116 sizes the raw desert source to 134.27% of this slot and
  // offsets it 17.13% to the left. This is the Figma crop, not a generic
  // cover calculation.
  figmaDesertImage: {
    width: '134.27%',
    marginLeft: '-17.13%',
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
  contentHeader: {
    minHeight: 22,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'transparent',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.lg,
  },
  ratingText: {
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: 12,
    lineHeight: TYPOGRAPHY.lineHeights.md,
    color: COLORS.dark,
  },
  wishlistBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    backgroundColor: COLORS.bgSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    padding: 12,
  },
  title: {
    flex: 1,
    paddingRight: 8,
    fontFamily: TYPOGRAPHY.families.medium,
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.dark,
    marginBottom: 0,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 20,
    marginTop: 5,
  },
  locationText: {
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: TYPOGRAPHY.sizes.xs,
    color: COLORS.textMuted,
    flex: 1,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 7,
  },
  priceContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  priceText: {
    fontFamily: TYPOGRAPHY.families.bold,
    fontSize: 16,
    lineHeight: TYPOGRAPHY.lineHeights.md,
    color: COLORS.dark,
  },
  perNightText: {
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: 12,
    lineHeight: TYPOGRAPHY.lineHeights.md,
    color: COLORS.textMuted,
  },
});
