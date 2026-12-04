import { AppText as Text } from '../ui/AppText';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { TYPOGRAPHY } from '../../constants/tokens';
import { useScreenLayout } from '../ui/useScreenLayout';

export function DashboardHeader({ role, userName }: { role: 'admin' | 'partner'; userName: string }) {
  const { gutter } = useScreenLayout();
  return (
    <View style={[styles.header, { paddingHorizontal: gutter }]}>
      <Text accessibilityRole="header" style={styles.role}>
        {role === 'admin' ? 'Quản trị hệ thống' : 'Quản lý chỗ nghỉ'}
      </Text>
      <Text style={styles.user}>{userName}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 56,
    paddingHorizontal: 20,
    paddingVertical: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 16,
    rowGap: 4,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  role: { fontFamily: TYPOGRAPHY.families.bold, fontSize: 15, lineHeight: 22, color: '#111827', flexShrink: 1 },
  user: { flexShrink: 1, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20, color: '#4B5563' },
});
