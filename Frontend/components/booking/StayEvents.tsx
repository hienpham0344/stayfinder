import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { COLORS } from '../../constants/tokens';
import { stayEvents, type StayEvent } from '../../services/stayActions';
import { formatVnd } from '../live/LiveUi';
import { AppText as Text } from '../ui/AppText';

const labels = { IN: 'Đã nhận phòng', OUT: 'Đã trả phòng', ABSENT: 'Không đến', CANCEL: 'Khách hủy phòng', INCIDENT: 'Cơ sở hủy do sự cố' };
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });

export function StayEvents({ token, admin = false }: { token: string; admin?: boolean }) {
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<StayEvent[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, fail] = useState(false);
  const [expanded, expand] = useState(admin);
  const [version, reload] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    setBusy(true); fail(false); setRows([]);
    stayEvents(token, admin, page).then(items => { if (active) setRows(items); })
      .catch(() => { if (active) fail(true); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [token, admin, page, version]));

  const color = admin ? COLORS.onPrimary : COLORS.textPrimary;
  function button(label: string, press: () => void) {
    return <Pressable accessibilityRole="button" style={styles.button} onPress={press}>
      <Text style={{ color, fontWeight: '600' }}>{label}</Text>
    </Pressable>;
  }
  return <View style={styles.wrap}>
    {busy ? <Text style={{ color }}>Đang tải thông báo…</Text> : error
      ? button('Không tải được thông báo · Thử lại', () => reload(version + 1)) : <>
        {button(expanded ? 'Thu gọn thông báo lưu trú' : 'Thông báo lưu trú · Xem tất cả', () => expand(!expanded))}
        {!rows.length && <Text style={{ color }}>Không có thông báo.</Text>}
        {rows.slice(0, expanded ? 20 : 1).map(r => <View key={r.detailId + r.action} style={styles.item}>
          <Text style={{ color }}>{labels[r.action]} · {r.name} · {date.format(new Date(r.createdAt))}</Text>
          <Text selectable style={{ color }}>Đơn {r.bookingId}</Text>
          {!!r.note && <Text style={{ color }}>{r.note}</Text>}
          {r.refundAmount > 0 && <Text style={{ color }}>Yêu cầu hoàn {formatVnd(r.refundAmount)}</Text>}
        </View>)}
        {expanded && <View style={styles.controls}>
          {page > 0 && button('Mới hơn', () => setPage(page - 1))}
          {button('Làm mới', () => { setPage(0); reload(version + 1); })}
          {rows.length === 20 && button('Cũ hơn', () => setPage(page + 1))}
        </View>}
      </>}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: 6, paddingVertical: 8 }, item: { gap: 4, paddingBottom: 10 },
  button: { minHeight: 46, justifyContent: 'center' }, controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
});
