import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { COLORS } from '../../constants/tokens';
import { stayActions, type StayQuote } from '../../services/stayActions';
import { useLiveState } from '../../state/LiveState';
import { LiveButton, LiveMessage, formatVnd } from '../live/LiveUi';
import { useAppNotice } from '../ui/AppNotice';
import { AppText as Text } from '../ui/AppText';
import { ChangeRoom } from './ChangeRoom';

export const stayLabels = {
  EXPECTED: 'Chờ nhận phòng', CANCELLED: 'Đã hủy', IN: 'Đã nhận phòng', OUT: 'Đã trả phòng', ABSENT: 'Không đến',
};

export function StayActions({ bookingId, token, onChanged }: { bookingId: string; token: string; onChanged?: () => void }) {
  const api = stayActions(bookingId, token);
  const [quote, setQuote] = useState<StayQuote>();
  const [selected, select] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [confirm, setConfirm] = useState(false);
  const { refreshBookings } = useLiveState();
  const notify = useAppNotice();
  const amount = quote?.rooms.reduce((sum, r) => sum + (selected.includes(r.detailId) ? r.amount : 0), 0) ?? 0;

  async function run(cancel: boolean) {
    if (busy) return;
    setBusy(true); fail(''); setConfirm(false);
    try {
      if (cancel) {
        await api.cancel(selected, amount);
        setQuote(undefined);
        notify('Đã hủy phòng. Số tiền chờ hoàn ' + formatVnd(amount));
        onChanged?.(); await refreshBookings();
      } else setQuote(await api.quote());
    } catch (e) {
      setQuote(undefined);
      fail(e instanceof Error ? e.message : 'Không thể cập nhật. Vui lòng tải lại.');
    } finally { select([]); setBusy(false); }
  }

  if (!quote) return <View>
    <ChangeRoom bookingId={bookingId} token={token} onChanged={onChanged} />
    <LiveButton secondary title={busy ? 'Đang tải…' : 'Xem chính sách và hủy phòng'} disabled={busy} onPress={() => void run(false)} />
    {!!error && <LiveMessage text={error} />}
  </View>;

  return <View style={styles.box}>
    <Text style={styles.text}>{quote.changing ? 'Đang xử lý đổi phòng. Bạn có thể hủy khi yêu cầu kết thúc.'
      : 'Hoàn 100% số tiền đã trả cho phòng được chọn nếu hủy trước ngày nhận phòng (giờ Việt Nam).'}</Text>
    {quote.rooms.map((room, index) => {
      const id = room.detailId;
      const checked = selected.includes(id);
      const disabled = !room.actions.includes('CANCEL') || busy || confirm;
      return <Pressable key={id} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} disabled={disabled}
        style={[styles.row, checked && styles.checked]}
        onPress={() => select(checked ? selected.filter(item => item !== id) : [...selected, id])}>
        <Text style={styles.text}>{room.actions.includes('CANCEL') ? checked ? '☑ ' : '☐ ' : ''}
          {index + 1}. {room.name} × {room.quantity} · {stayLabels[room.status]}</Text>
        <Text style={styles.text}>{room.checkIn} → {room.checkOut} · {formatVnd(room.amount)}</Text>
        <Text style={styles.text}>{room.actions.includes('CANCEL')
          ? 'Hủy miễn phí trước 00:00 ngày ' + room.checkIn.split('-').reverse().join('/') + ' (giờ Việt Nam)'
          : 'Không thể hủy'}</Text>
      </Pressable>;
    })}
    {selected.length > 0 && <>
      <Text style={styles.text}>Phí hủy {formatVnd(0)}</Text>
      <Text style={styles.text}>Dự kiến hoàn {formatVnd(amount)}</Text>
      <LiveButton disabled={busy} title={confirm ? 'Xác nhận hủy các phòng đã chọn' : 'Kiểm tra trước khi hủy'}
        onPress={() => confirm ? void run(true) : setConfirm(true)} />
    </>}
    <LiveButton secondary disabled={busy} title="Quay lại" onPress={() => { setConfirm(false); setQuote(undefined); select([]); }} />
  </View>;
}

const styles = StyleSheet.create({
  box: { gap: 8, marginTop: 12 },
  text: { color: COLORS.textPrimary, lineHeight: 22 },
  row: { minHeight: 48, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: COLORS.borderControl },
  checked: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
});
