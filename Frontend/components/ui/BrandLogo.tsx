import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { AppText as Text } from './AppText';
import { COLORS, TYPOGRAPHY } from '../../constants/tokens';

interface BrandLogoProps {
  theme?: 'light' | 'dark' | 'warm';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  tagline?: string;
  style?: ViewStyle;
}

const ICON_SIZES = {
  sm: 32,
  md: 40,
  lg: 48,
} as const;

const TEXT_SIZES = {
  sm: { fontSize: 19, lineHeight: 24 },
  md: { fontSize: 23, lineHeight: 28 },
  lg: { fontSize: 27, lineHeight: 32 },
} as const;

export function BrandLogo({
  theme = 'light',
  size = 'md',
  showTagline = false,
  tagline = 'Đặt phòng tinh gọn, trải nghiệm trọn vẹn',
  style,
}: BrandLogoProps) {
  const iconSize = ICON_SIZES[size];
  const textSize = TEXT_SIZES[size];
  if (theme === 'warm') {
    const markSize = Math.round(iconSize * 0.7);
    const color = '#AC5936';
    return (
      <View style={[styles.row, { gap: 8 }, style]}>
        <Svg width={markSize} height={markSize} viewBox="0 0 36 36" fill="none">
          <Path d="M2 16 17 3 32 16 M25 9V5h4v8 M6 14v16h12 M13 30V19h5"
            stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M26 35s7-7 7-12a7 7 0 1 0-14 0c0 5 7 12 7 12Z M26 20a3 3 0 1 0 0 6 3 3 0 1 0 0-6Z" fill={color} fillRule="evenodd" />
        </Svg>
        <View style={styles.copy}>
          <Text style={{ fontFamily: 'DMSerifDisplay-Regular', fontSize: textSize.fontSize + 2, color }}>StayFinder</Text>
          {showTagline && <Text style={[styles.tagline, styles.warmTagline]}>{tagline}</Text>}
        </View>
      </View>
    );
  }
  const light = theme !== 'dark';

  return (
    <View style={[styles.row, style]}>
      <View style={[styles.badge, { width: iconSize, height: iconSize, borderRadius: Math.round(iconSize * 0.28) }]}>
        <Svg width={iconSize} height={iconSize} viewBox="0 0 40 40" fill="none">
          <Defs>
            <LinearGradient id="stayfinderBadge" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={'#0F766E'} />
              <Stop offset="1" stopColor={'#0F172A'} />
            </LinearGradient>
          </Defs>
          <Rect width="40" height="40" rx="11" fill="url(#stayfinderBadge)" />
          {/* Location pin + roof silhouette */}
          <Path
            d="M20 7.5C14.753 7.5 10.5 11.753 10.5 17C10.5 23.625 18.18 31.12 19.44 32.31C19.756 32.608 20.244 32.608 20.56 32.31C21.82 31.12 29.5 23.625 29.5 17C29.5 11.753 25.247 7.5 20 7.5Z"
            fill="#FFFFFF"
            fillOpacity={0.16}
            stroke="#FFFFFF"
            strokeWidth="1.8"
          />
          {/* Minimalist roof & archway inside pin */}
          <Path
            d="M15.2 17.6L20 13.4L24.8 17.6"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M17.5 21.8V18.9C17.5 17.52 18.62 16.4 20 16.4C21.38 16.4 22.5 17.52 22.5 18.9V21.8"
            stroke={'#5EEAD4'}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </Svg>
      </View>
      <View style={styles.copy}>
        <View style={styles.wordmark}>
        <Text style={[styles.brandPrimary, textSize, light ? styles.lightPrimary : styles.darkPrimary]}>Stay</Text>
          <Text style={[styles.brandAccent, textSize, light ? styles.lightAccent : styles.darkAccent]}>Finder</Text>
        </View>
        {showTagline && (
          <Text style={[styles.tagline, light ? styles.lightTagline : styles.darkTagline]}>{tagline}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  badge: {
    overflow: 'hidden',
    flexShrink: 0,
  },
  copy: {
    minWidth: 0,
    flexShrink: 1,
  },
  wordmark: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  brandPrimary: {
    fontFamily: TYPOGRAPHY.families.bold,
    letterSpacing: -0.5,
  },
  brandAccent: {
    fontFamily: TYPOGRAPHY.families.semibold,
    letterSpacing: -0.4,
  },
  lightPrimary: { color: '#0F172A' },
  lightAccent: { color: '#0F766E' },
  darkPrimary: { color: COLORS.textPrimary },
  darkAccent: { color: COLORS.primaryMuted },
  tagline: {
    marginTop: 2,
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: 12,
    lineHeight: 16,
  },
  lightTagline: { color: '#64748B' },
  warmTagline: { color: '#5F646A' },
  darkTagline: { color: COLORS.textMuted },
});
