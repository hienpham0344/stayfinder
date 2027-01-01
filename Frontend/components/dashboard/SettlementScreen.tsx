import { useCallback, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { recordPayout, settlements, type Settlement, type SettlementRole } from '../../services/settlements';
import { useLiveState } from '../../state/LiveState';
import { formatVnd } from '../live/LiveUi';
import { AppText as Text } from '../ui/AppText';
import { LoadingSkeleton } from '../ui/AsyncFeedback';
import { useScreenLayout } from '../ui/useScreenLayout';
import { useSessionResource } from './useSessionResource';

const labels = {
  OPEN: 'Tạm tính', READY: 'Chờ chi trả', PAID: 'Đã chi trả',
  ZERO: 'Không có khoản phải trả', REFUND_PENDING: 'Chờ xử lý hoàn tiền',
};

function changeMonth(month: string, offset: number) {
  const [year, index] = month.split('-').map(Number);
  return new Date(Date.UTC(year, index - 1 + offset, 1)).toISOString().slice(0, 7);
}

function Action({ title, disabled, onPress }: { title: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={[styles.button, disabled && styles.disabled]}>
      <Text style={styles.link}>{title}</Text>
    </Pressable>
  );
}

function Statement({ row, admin, token, refresh, disabled }: {
  row: Settlement; admin: boolean; token: string; refresh: () => void; disabled: boolean;
}) {
  const [reference, setReference] = useState('');
  const [proof, setProof] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const valid = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(reference.trim()) && /^https:\/\/\S+$/.test(proof.trim());

  async function save() {
    if (busy || disabled || !valid) return;
    setBusy(true);
    setError('');
    try {
      await recordPayout(token, row, reference, proof);
      refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể ghi nhận chi trả.');
      refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.name}>{row.partnerName || 'Đối tác'} · {labels[row.status]}</Text>
      {admin && <Text selectable style={styles.note}>{row.partnerId}</Text>}
      <Text>Doanh thu ({row.detailCount} lượt lưu trú)   {formatVnd(row.gross)}</Text>
      <Text>Hoàn tiền   − {formatVnd(row.refunds)}</Text>
      <Text>Hoa hồng ({row.commissionPercent}%)   − {formatVnd(row.commission)}</Text>
      <Text style={styles.total}>{row.status === 'PAID' ? 'Đã trả' : 'Thực nhận'}   {formatVnd(row.payout)}</Text>
      {row.status === 'PAID' && (
        <>
          <Text selectable>Mã giao dịch · {row.transferReference}</Text>
          {!!row.recordedAt && <Text>Ghi nhận lúc {new Date(row.recordedAt).toLocaleString('vi-VN')}</Text>}
          {!!row.proofUrl && <Action title="Xem chứng từ chuyển khoản" onPress={() => {
            if (row.proofUrl?.startsWith('https://')) {
              void Linking.openURL(row.proofUrl).catch(() => setError('Không thể mở chứng từ.'));
            }
          }} />}
        </>
      )}
      {admin && row.status === 'READY' && (
        <>
          <Text style={styles.note}>Chỉ ghi nhận sau khi đã chuyển đúng số tiền. Chứng từ sẽ hiển thị cho đối tác.</Text>
          <TextInput style={styles.input} accessibilityLabel="Mã giao dịch" placeholder="Mã giao dịch ngân hàng"
            autoCapitalize="none" autoCorrect={false} maxLength={128} value={reference} editable={!busy} onChangeText={setReference} />
          <TextInput style={styles.input} accessibilityLabel="Liên kết chứng từ" placeholder="https://… (chứng từ)"
            keyboardType="url" autoCapitalize="none" autoCorrect={false} maxLength={2048} value={proof} editable={!busy} onChangeText={setProof} />
          <Action title={busy ? 'Đang lưu…' : 'Ghi nhận đã chuyển khoản'} disabled={disabled || busy || !valid} onPress={save} />
        </>
      )}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    </View>
  );
}

export function SettlementScreen({ role }: { role: SettlementRole }) {
  const { token, isOfflineDemo } = useLiveState();
  const { gutter } = useScreenLayout();
  const current = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 7);
  const [month, setMonth] = useState(() => changeMonth(current, -1));
  const load = useCallback((session: string) => settlements(session, role, month), [role, month]);
  const { data, error, loading, refreshing, refresh } = useSessionResource(isOfflineDemo ? null : token, load);

  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={styles.screen} contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}>
      <Text accessibilityRole="header" style={styles.title}>Đối soát tháng {month.slice(5)}/{month.slice(0, 4)}</Text>
      <Text style={styles.note}>Tính theo ngày trả phòng. Hoa hồng tính trên doanh thu sau hoàn tiền. Chốt chi trả sau khi hết tháng.</Text>
      <View style={styles.controls}>
        <Action title="‹ Tháng trước" onPress={() => setMonth(changeMonth(month, -1))} />
        <Action title="Tháng sau ›" disabled={month >= current} onPress={() => setMonth(changeMonth(month, 1))} />
        <Action title={refreshing ? 'Đang tải…' : 'Làm mới'} disabled={!token || isOfflineDemo || refreshing || loading} onPress={refresh} />
      </View>
      {(!token || isOfflineDemo) && <Text>Đăng nhập trực tuyến để xem đối soát.</Text>}
      {loading && <LoadingSkeleton light label="Đang tải đối soát…" variant="compact" />}
      {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      {data?.length === 0 && <Text>Chưa có lượt lưu trú đủ điều kiện trong tháng này.</Text>}
      {token && data?.map(row => (
        <Statement key={row.month + row.partnerId + row.status + row.payout} row={row} admin={role === 'admin'}
          token={token} refresh={refresh} disabled={refreshing || !!error} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F9FAFB' },
  content: { paddingVertical: 24, gap: 16, maxWidth: 880, width: '100%', alignSelf: 'center' },
  controls: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  title: { fontSize: 24, fontWeight: '700', color: '#111827' },
  card: { backgroundColor: '#FFFFFF', padding: 18, borderRadius: 14, gap: 10, borderWidth: 1, borderColor: '#E5E7EB' },
  name: { fontSize: 18, fontWeight: '700', color: '#111827' },
  total: { fontSize: 20, fontWeight: '700', color: '#166534' },
  note: { color: '#4B5563', fontSize: 14 },
  button: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', backgroundColor: '#EEF2FF', borderRadius: 8 },
  link: { color: '#3730A3', fontWeight: '700' },
  disabled: { opacity: 0.5 },
  input: { color: '#111827', minHeight: 46, borderWidth: 1, borderColor: '#9CA3AF', borderRadius: 8, padding: 10, fontSize: 16 },
  error: { color: '#B91C1C' },
});
