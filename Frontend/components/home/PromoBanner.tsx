import { AppText as Text } from '../ui/AppText';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ArrowRight } from '../../constants/icons';
import { COLORS, TYPOGRAPHY } from '../../constants/tokens';
import { StayImage } from '../ui/StayImage';
import { useScreenLayout } from '../ui/useScreenLayout';

const heroPhoto = require('../../assets/figma/se121-parity/gallery/villa-photo-1.png');

export function PromoBanner({ onPress }: { onPress?: () => void }) {
  const { gutter } = useScreenLayout();
  return <Pressable onPress={onPress} style={[s.hero, { marginHorizontal: gutter }]} accessibilityRole="button" accessibilityLabel="Khám phá chỗ ở">
    <StayImage source={heroPhoto} style={s.photo} accessibilityLabel="Phòng nghỉ rộng rãi, nhiều ánh sáng" />
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: COLORS.photoScrim }]} />
    <View style={s.copy}>
      <Text style={s.title}>Chỗ ở cho chuyến đi của bạn</Text>
      <View style={s.bottom}><Text style={s.subtitle}>Xem phòng và so sánh giá</Text><View style={s.arrow}><ArrowRight size={22} color={COLORS.onPrimary} strokeWidth={1.5} /></View></View>
    </View>
  </Pressable>;
}

const s = StyleSheet.create({
  hero: { minHeight: 220, borderRadius: 12, overflow: 'hidden', backgroundColor: COLORS.bgSecondary, marginBottom: 24 },
  photo: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  copy: { flex: 1, justifyContent: 'flex-end', padding: 16, paddingTop: 64 },
  title: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 24, lineHeight: 34, color: COLORS.photoText, marginBottom: 8 },
  bottom: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  subtitle: { flex: 1, color: COLORS.photoText, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22 },
  arrow: { width: 48, height: 48, borderRadius: 12, backgroundColor: COLORS.primary, justifyContent: 'center', alignItems: 'center' },
});
