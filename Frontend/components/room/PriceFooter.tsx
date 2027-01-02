import { useScreenLayout } from '../ui/useScreenLayout';
import { AppText as Text } from '../ui/AppText';
import { formatMoney } from '../../utils/frontendState';
import { useUserWindowDimensions } from '../ui/useUserWindowDimensions';
import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADII, SIZES, TYPOGRAPHY } from '../../constants/tokens';

interface PriceFooterProps {
  pricePerNight: number;
  priceLabel?: string;
  eyebrowLabel?: string;
  unitLabel?: string;
  onCompare: () => void;
}

export const PriceFooter: React.FC<PriceFooterProps> = ({ pricePerNight, priceLabel, eyebrowLabel = "GIÁ MỖI ĐÊM", unitLabel = "/ đêm", onCompare }) => {
  const insets = useSafeAreaInsets();
  const { gutter } = useScreenLayout();
  const { width, fontScale } = useUserWindowDimensions();
  const compact = width <= 340;
  const stacked = compact || (width < 400 && !!priceLabel) || fontScale > 1.2;

  return (
    <View style={[styles.container, stacked && styles.stackedContainer, { paddingBottom: Math.max(12, insets.bottom), paddingHorizontal: gutter }]}>
      <View style={[styles.priceBlock, stacked && styles.stackedPrice]}>
        <Text style={styles.eyebrow}>{eyebrowLabel}</Text>
        <View style={styles.priceRow}>
          <Text style={[styles.price, compact && styles.compactPrice]}>
            {priceLabel ?? formatMoney(pricePerNight)}
          </Text>
          {!!unitLabel && <Text style={[styles.night, compact && styles.compactNight]}>{unitLabel}</Text>}
        </View>
      </View>

      <Pressable
        onPress={onCompare}
        style={({ pressed }) => [styles.button, compact && styles.compactButton, stacked && styles.stackedButton, pressed && styles.pressed]}
        accessibilityRole="button"
      >
        <Text style={[styles.buttonText, compact && styles.compactButtonText]}>So sánh giá</Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flexShrink: 0, gap: 12, backgroundColor: COLORS.bgMain, borderTopWidth: 1, borderTopColor: COLORS.borderLight, paddingTop: 16, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',  },
  stackedContainer: { flexDirection: 'column', alignItems: 'stretch' },
  stackedPrice: { flex: 0 },
  stackedButton: { maxWidth: '100%', alignSelf: 'stretch' },
  priceBlock: { flex: 1, minWidth: 0 },
  eyebrow: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16, letterSpacing: 0.3 },
  priceRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 4 },
  price: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, lineHeight: 24 },
  compactPrice: { fontSize: 20, lineHeight: 28 },
  night: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  compactNight: { fontSize: 14, lineHeight: 20 },
  button: { maxWidth: '50%', minHeight: SIZES.button, paddingVertical: 12, paddingHorizontal: 16, borderRadius: RADII.md, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' },
  compactButton: { paddingHorizontal: 12 },
  buttonText: { textAlign: 'center', color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  compactButtonText: { fontSize: 16, lineHeight: 24 },
  pressed: { opacity: 0.94 },
});
