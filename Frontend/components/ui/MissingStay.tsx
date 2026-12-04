import React from 'react';
import { View } from 'react-native';
import { AppText as Text } from './AppText';
import { router } from 'expo-router';
import { Button } from './Button';
import { COLORS, TYPOGRAPHY } from '../../constants/tokens';

export function MissingStay({ message = 'Chỗ ở này không còn khả dụng.' }: { message?: string }) {
  return <View style={{ flex: 1, backgroundColor: COLORS.bgMain, padding: 24, justifyContent: 'center', gap: 16 }}><Text accessibilityRole="header" style={{ fontFamily: TYPOGRAPHY.families.bold, fontSize: 24, color: COLORS.dark }}>{message}</Text><Button title="Tìm chỗ ở khác" onPress={() => router.replace('/search')} /></View>;
}
