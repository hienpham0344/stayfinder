import React, { createContext, forwardRef, useContext } from 'react';
import { Platform, StyleSheet, Text as NativeText, type TextProps, type TextStyle } from 'react-native';
import { TYPOGRAPHY } from '../../constants/tokens';

export const FontAvailability = createContext(true);
const NestedText = createContext(false);
const variants = {
  body: { fontSize: 16, lineHeight: 24 },
  label: { fontSize: 14, lineHeight: 22, fontFamily: TYPOGRAPHY.families.medium },
  caption: { fontSize: 12, lineHeight: 18 },
  title: { fontSize: 24, lineHeight: 36, fontFamily: TYPOGRAPHY.families.semibold },
  section: { fontSize: 20, lineHeight: 30, fontFamily: TYPOGRAPHY.families.semibold },
  hero: { fontSize: 28, lineHeight: 42, fontFamily: TYPOGRAPHY.families.semibold },
  button: { fontSize: 16, lineHeight: 24, fontFamily: TYPOGRAPHY.families.semibold },
} satisfies Record<string, TextStyle>;

export function resolveTextStyle(style: TextStyle, fontsAvailable: boolean): TextStyle {
  const result = { ...style };
  if (typeof result.fontSize === 'number') {
    result.lineHeight = Math.max(result.lineHeight ?? 0, Math.ceil(result.fontSize * 1.5));
  }
  if (result.fontWeight && (!result.fontFamily || result.fontFamily.startsWith('PlusJakartaSans'))) {
    const weight = result.fontWeight === 'bold' ? 700 : Number(result.fontWeight);
    result.fontFamily = weight >= 700 ? TYPOGRAPHY.families.bold : weight >= 600 ? TYPOGRAPHY.families.semibold
      : weight >= 500 ? TYPOGRAPHY.families.medium : TYPOGRAPHY.families.regular;
    result.fontWeight = undefined;
  }
  if (!fontsAvailable && result.fontFamily?.startsWith('PlusJakartaSans')) {
    result.fontWeight = result.fontFamily.endsWith('-Bold') ? '700' : result.fontFamily.endsWith('-SemiBold') ? '600'
      : result.fontFamily.endsWith('-Medium') ? '500' : '400';
    result.fontFamily = undefined;
  }
  // Android needs the font's ascender/descender space, particularly for Vietnamese.
  if (Platform.OS === 'android') result.includeFontPadding = true;
  return result;
}

export const AppText = forwardRef<React.ElementRef<typeof NativeText>, TextProps & { variant?: keyof typeof variants }>(
  function AppText({ variant, style, children, ...props }, ref) {
    const nested = useContext(NestedText);
    const fontsAvailable = useContext(FontAvailability);
    const base = nested && !variant ? {} : { fontFamily: TYPOGRAPHY.families.regular, ...variants[variant ?? 'body'] };
    const supplied = StyleSheet.flatten(style);
    const resolved = { ...base, ...supplied };
    if (supplied?.fontSize !== undefined && supplied.lineHeight === undefined) resolved.lineHeight = undefined;
    return <NativeText ref={ref} {...props} style={resolveTextStyle(resolved, fontsAvailable)}>
      <NestedText.Provider value>{children}</NestedText.Provider>
    </NativeText>;
  },
);
