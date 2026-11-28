import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CalendarCheck, CalendarDays, CheckCircle2, CreditCard, X } from '../../constants/icons';
import { formatVnd } from '../../components/live/LiveUi';
import { type ManagementStatistics, stayApi } from '../../services/api';
import { useLiveState } from '../../state/LiveState';

export default function AdminOverviewScreen() {
  const { token } = useLiveState();
  const [stats, setStats] = useState<ManagementStatistics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    setStats(null);
    setError('');
    setLoading(Boolean(token));
    if (!token) return;

    let active = true;
    void stayApi.adminStatistics(token)
      .then((result) => { if (active) setStats(result); })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : 'Không thể tải thống kê.');
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [token, reload]);

  const metrics = stats ? [
    { label: 'Tổng lượt đặt phòng', value: stats.totalBookings.toLocaleString('vi-VN'), icon: CalendarDays },
    { label: 'Đơn đang chờ', value: stats.pendingBookings.toLocaleString('vi-VN'), icon: CalendarCheck },
    { label: 'Đơn đã hoàn tất', value: stats.completedBookings.toLocaleString('vi-VN'), icon: CheckCircle2 },
    { label: 'Đơn đã hủy', value: stats.cancelledBookings.toLocaleString('vi-VN'), icon: X },
    { label: 'Doanh thu đã nhận', value: formatVnd(stats.receivedRevenue), icon: CreditCard },
  ] : [];

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Tổng quan hệ thống</Text>
        {!!token && (
          <Pressable accessibilityRole="button" disabled={loading} onPress={() => setReload((current) => current + 1)}>
            <Text style={styles.link}>Làm mới</Text>
          </Pressable>
        )}
      </View>
      {!token && <Text style={styles.message}>Đăng nhập bằng tài khoản quản trị để xem thống kê.</Text>}
      {loading && <ActivityIndicator color="#4648D4" accessibilityLabel="Đang tải thống kê" />}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!token && (
        <View style={styles.grid}>
          {metrics.map(({ label, value, icon: Icon }) => (
            <View key={label} style={styles.card}>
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
  title: { color: '#111827', fontSize: 26, fontWeight: '800' },
  link: { color: '#4648D4', fontWeight: '700', paddingVertical: 12 },
  message: { color: '#374151' },
  error: { color: '#B91C1C' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  card: { flexGrow: 1, flexBasis: 190, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, padding: 20, gap: 8 },
  label: { color: '#374151', fontWeight: '600' },
  value: { color: '#111827', fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
