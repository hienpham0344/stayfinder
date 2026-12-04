import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { COLORS } from '../../constants/tokens';
import { AppText as Text } from '../ui/AppText';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { useScreenLayout } from '../ui/useScreenLayout';
import { LoadingSkeleton, RefreshStatus } from '../ui/AsyncFeedback';

export function UiDiagnostics() {
  if (!__DEV__) return null;
  return <UiDiagnosticsContent />;
}

function UiDiagnosticsContent() {
  const layout = useScreenLayout();
  const [value, setValue] = useState('Nguyễn Thị Bảo Trâm');
  const [error, setError] = useState(false);
  return <KeyboardAvoidingView style={[styles.screen, { paddingTop: layout.insets.top }]}
    enabled={Platform.OS !== 'web'} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingHorizontal: layout.gutter, paddingBottom: layout.insets.bottom + 24 }]}>
      <Text variant="title" style={styles.text}>Kiểm tra giao diện</Text>
      <Text variant="caption" selectable style={styles.muted}>{Platform.OS} · {Math.round(layout.width)} × {Math.round(layout.height)} dp · cỡ chữ {layout.fontScale.toFixed(2)}×</Text>
      <Text variant="caption" style={styles.muted}>Safe-area: {JSON.stringify(layout.insets)}</Text>
      <View style={styles.samples}>
        <Text variant="title" style={styles.text}>StayFinder</Text>
        <Text variant="hero" style={styles.text}>Welcome back</Text>
        <Text variant="title" style={styles.text}>Đăng nhập · ĐẶT PHÒNG</Text>
        <Text style={styles.text}>Ắ Ằ Ẳ Ẵ Ặ · Ấ Ầ Ẩ Ẫ Ậ · Ế Ề Ể Ễ Ệ</Text>
        <Text style={styles.text}>Nguyễn Thị Bảo Trâm · g p q y · 12.345.678 ₫</Text>
      </View>
      <Input label="Họ và tên" value={value} onChangeText={setValue} returnKeyType="done"
        error={error ? 'Thông tin chưa hợp lệ. Vui lòng kiểm tra họ tên và thử lại sau khi kết nối được khôi phục.' : undefined} />
      <Button title={error ? 'Ẩn thông báo lỗi' : 'Hiện thông báo lỗi dài'} onPress={() => setError(!error)} />
      <Button title="Đang xử lý yêu cầu của bạn" loading />
      <RefreshStatus label="Đang cập nhật chỗ ở…" />
      <LoadingSkeleton label="Đang tải chỗ ở…" variant="compact" />
      <Button title="Kiểm tra đăng nhập" onPress={() => router.push('/auth/demo?mode=login')} />
      <Button title="Kiểm tra đăng ký" variant="secondary" onPress={() => router.push('/auth/demo?mode=create')} />
      <Button title="Về trang chủ" variant="ghost" onPress={() => router.dismissTo('/')} />
    </ScrollView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bgMain },
  content: { gap: 16, paddingTop: 20, width: '100%', maxWidth: 600, alignSelf: 'center' },
  text: { color: COLORS.textPrimary },
  muted: { color: COLORS.textSecondary },
  samples: { gap: 12, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.borderLight, paddingVertical: 16 },
});
