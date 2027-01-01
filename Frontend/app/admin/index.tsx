import { Link } from 'expo-router';
import { useScreenLayout } from '../../components/ui/useScreenLayout';
import { AppText as Text } from '../../components/ui/AppText';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { CalendarCheck, CalendarDays, CheckCircle2, CreditCard, X } from '../../constants/icons';
import { useSessionResource } from '../../components/dashboard/useSessionResource';
import { LoadingSkeleton, RefreshStatus } from '../../components/ui/AsyncFeedback';
import { formatVnd } from '../../components/live/LiveUi';
import { stayApi } from '../../services/api';
import { useLiveState } from '../../state/LiveState';

export default function AdminOverviewScreen() {
  const { gutter, width, fontScale } = useScreenLayout();
  const stacked = width < 768 || fontScale >= 1.3;
  const { token } = useLiveState();
  const { data: stats, loading, refreshing, error, refresh } = useSessionResource(token, stayApi.adminStatistics);

  const metrics = stats ? [
    { label: 'Tổng lượt đặt phòng', value: stats.totalBookings.toLocaleString('vi-VN'), icon: CalendarDays },
    { label: 'Đơn đang chờ', value: stats.pendingBookings.toLocaleString('vi-VN'), icon: CalendarCheck },
    { label: 'Đơn đã hoàn tất', value: stats.completedBookings.toLocaleString('vi-VN'), icon: CheckCircle2 },
    { label: 'Đơn đã hủy', value: stats.cancelledBookings.toLocaleString('vi-VN'), icon: X },
    { label: 'Doanh thu đã nhận', value: formatVnd(stats.receivedRevenue), icon: CreditCard },
  ] : [];

  return (
    <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Tổng quan hệ thống</Text>
        {!!token && <Link href="/notifications" style={styles.link}>Thông báo</Link>}
        {!!token && <Link href="/support" style={styles.link}>Hỗ trợ và kiểm duyệt</Link>}
        <Link href="/admin/settlements" style={styles.link}>Đối soát đối tác</Link>
        {!!token && (
          <Pressable accessibilityRole="button" disabled={loading || refreshing} onPress={refresh}>
            <Text style={styles.link}>{error ? 'Thử lại' : 'Làm mới'}</Text>
          </Pressable>
        )}
      </View>
      {!token && <Text style={styles.message}>Đăng nhập bằng tài khoản quản trị để xem thống kê.</Text>}
      {loading && <LoadingSkeleton light label="Đang tải thống kê…" variant="compact" />}
      {refreshing && <RefreshStatus light label="Đang cập nhật thống kê…" />}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!token && (
        <View style={[styles.grid, stacked && { flexDirection: 'column' }]}>
          {metrics.map(({ label, value, icon: Icon }) => (
            <View key={label} style={[styles.card, stacked && { flexBasis: 'auto', width: '100%' }]}>
              <Icon size={20} color="#4648D4" />
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.value}>{value}</Text>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#F9FAFB' },
  content: { padding: 24, gap: 20, maxWidth: 1440, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  title: { color: '#111827', fontSize: 24, fontWeight: '600' },
  link: { color: '#4648D4', fontWeight: '700', paddingVertical: 12 },
  message: { color: '#374151' },
  error: { color: '#B91C1C' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  card: { flexGrow: 1, flexBasis: 190, flexShrink: 1, maxWidth: '100%', minWidth: 0, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, padding: 20, gap: 8 },
  label: { color: '#374151', fontWeight: '600' },
  value: { color: '#111827', fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
