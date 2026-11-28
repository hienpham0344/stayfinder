import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

export function DashboardHeader({ role, userName }: { role: 'admin' | 'partner'; userName: string }) {
  return (
    <View style={styles.header}>
      <Text accessibilityRole="header" style={styles.role}>
        {role === 'admin' ? 'Quản trị hệ thống' : 'Quản lý chỗ nghỉ'}
      </Text>
      <Text style={styles.user} numberOfLines={1}>{userName}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 56,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  role: { fontSize: 15, fontWeight: '700', color: '#111827' },
  user: { flexShrink: 1, fontSize: 14, color: '#4B5563' },
});
