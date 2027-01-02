import React, { useState, useEffect, useMemo } from 'react';
import { Image, View, Pressable, StyleSheet } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { LiveButton, LiveField, LiveMessage, formatVnd } from '../live/LiveUi';
import { ApiBookingDetail, ApiError, ApiRoom, stayApi } from '../../services/api';
import { bookingChanges, ChangeResult } from '../../services/bookingChanges';
import { COLORS as c, TYPOGRAPHY } from '../../constants/tokens';
import { travelNights, validTravelDates } from '../../utils/frontendState';
import { useLiveState } from '../../state/LiveState';
import { isBookableRoom, stayPriceChanged } from '../room/liveRoomChoice';

export function ChangeRoom({
  bookingId,
  token,
  onChanged,
}: {
  bookingId: string;
  token: string;
  onChanged?: () => void;
}) {
  const api = useMemo(() => bookingChanges(bookingId, token), [bookingId, token]);
  const { refreshBookings } = useLiveState();
  const [open, show] = useState(false);
  const [details, setDetails] = useState<ApiBookingDetail[]>([]);
  const [detail, select] = useState<ApiBookingDetail>();
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [rooms, options] = useState<ApiRoom[]>([]);
  const [roomId, choose] = useState('');
  const [result, setResult] = useState<ChangeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [notice, notify] = useState('');
  const pending = result?.status === 'PENDING' || result?.status === 'REFUND_PENDING';

  function resetQuote() {
    setResult(null);
    options([]);
    choose('');
    fail('');
    notify('');
  }
  function pick(d: ApiBookingDetail) {
    resetQuote();
    select(d);
    setStart(d.checkInDate);
    setEnd(d.checkOutDate);
    choose(d.roomId ?? '');
  }
  async function perform(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    fail('');
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && !pending) {
        resetQuote();
        fail('Giá hoặc tình trạng phòng đã thay đổi. Vui lòng chọn lại phòng và xem chênh lệch mới.');
        return;
      }
      fail(e instanceof Error ? e.message : 'Không thể xử lý thay đổi. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }
  async function load() {
    const current = await api.current();
    if (current) {
      setResult(current);
      show(true);
      return;
    }
    const booking = await stayApi.booking(bookingId, token);
    const available = booking.details.filter((d) => !d.stayStatus || d.stayStatus === 'EXPECTED');
    setDetails(available);
    if (available.length) pick(available[0]);
    else select(undefined);
    if (pending) {
      const changed = booking.details.some((d) => d.roomSnapshotId === result?.snapshotId);
      setResult(null);
      notify(changed ? 'Đã cập nhật lịch ở.' : 'Yêu cầu đã hết hạn. Lịch cũ được giữ nguyên.');
      onChanged?.();
      await refreshBookings();
    }
  }
  useEffect(() => {
    let active = true;
    api
      .current()
      .then((v) => {
        if (active && v) {
          setResult(v);
          show(true);
        }
      })
      .catch(() => {
        if (active) fail('Chưa tải được trạng thái đổi phòng.');
      });
    return () => {
      active = false;
    };
  }, [api]);
  const selection = { detailId: detail?.id ?? '', roomId, checkIn: start, checkOut: end };
  const action = (label: string, selected: boolean, onPress: () => void) => (
    <Pressable
      key={label}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      disabled={busy}
      onPress={onPress}
      style={[s.option, selected && { borderColor: c.accentOrange }]}
    >
      <Text style={s.body}>
        {selected ? '●  ' : '○  '}
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 10 }}>
      <LiveButton
        secondary
        title={open ? 'Thu gọn thay đổi' : 'Đổi ngày hoặc phòng'}
        disabled={busy}
        onPress={() => {
          show(!open);
          if (!open) void perform(load);
        }}
      />
      {!!error && <LiveMessage text={error} />}
      {open && (
        <View style={s.panel}>
          {!!notice && <Text style={s.title}>{notice}</Text>}
          {!pending && result?.status !== 'APPLIED' && (
            <>
              <Text style={s.title}>Chọn phòng cần đổi</Text>
              {details.map((d, i) =>
                action(
                  i + 1 + '. ' + d.roomName + ' · ' + d.checkInDate + ' → ' + d.checkOutDate,
                  d.id === detail?.id,
                  () => pick(d),
                ),
              )}
              {!detail && !busy && <Text style={s.body}>Không còn phòng đủ điều kiện đổi.</Text>}
              {detail && (
                <>
                  <LiveField
                    editable={!busy}
                    label="Ngày nhận (YYYY-MM-DD)"
                    value={start}
                    onChangeText={(v) => {
                      resetQuote();
                      setStart(v);
                      choose(detail.roomId ?? '');
                    }}
                  />
                  <LiveField
                    editable={!busy}
                    label="Ngày trả (YYYY-MM-DD)"
                    value={end}
                    onChangeText={(v) => {
                      resetQuote();
                      setEnd(v);
                      choose(detail.roomId ?? '');
                    }}
                  />
                  <LiveButton
                    title="Tìm phòng khác"
                    secondary
                    disabled={busy || !validTravelDates(start, end)}
                    onPress={() =>
                      void perform(async () => {
                        const page = await stayApi.rooms(
                          detail.accommodationId!,
                          start,
                          end,
                          detail.guests ?? 1,
                        );
                        const alternatives = page.content.filter((r) => r.id !== detail.roomId &&
                          isBookableRoom(r, detail.accommodationId!, detail.guests ?? 1));
                        options(alternatives);
                        choose(detail.roomId ?? '');
                        notify('');
                        setResult(null);
                        if (!alternatives.length)
                          notify('Không có phòng khác phù hợp.');
                      })
                    }
                  />
                  {action('Giữ phòng hiện tại', roomId === detail.roomId, () => {
                    choose(detail.roomId!);
                    setResult(null);
                  })}
                  {rooms.map((r, i) =>
                    action(
                      i + 1 + '. ' + r.name + ' · TB ' + formatVnd(r.price) + '/đêm'
                        + (r.stayTotal == null ? '' : ' · Tổng ' + formatVnd(r.stayTotal)),
                      r.id === roomId,
                      () => {
                        choose(r.id);
                        setResult(null);
                      },
                    ),
                  )}
                  <LiveButton
                    title="Xem chênh lệch"
                    disabled={
                      busy ||
                      !validTravelDates(start, end) ||
                      !roomId ||
                      (roomId === detail.roomId &&
                        start === detail.checkInDate &&
                        end === detail.checkOutDate)
                    }
                    onPress={() => void perform(async () => {
                      setResult(null);
                      setResult(await api.quote(selection));
                    })}
                  />
                </>
              )}
            </>
          )}
          {result && (
            <>
              <Text style={s.title}>
                {result.roomName} · {result.checkIn} → {result.checkOut}
              </Text>
              {result.status === 'QUOTE' && stayPriceChanged(rooms.find((r) => r.id === roomId)?.stayTotal, result) &&
                <Text accessibilityRole="alert" style={s.body}>Giá đã thay đổi. Vui lòng kiểm tra báo giá mới trước khi xác nhận.</Text>}
              <Text style={s.body}>Tổng tiền phòng mới cho {travelNights(result.checkIn, result.checkOut)} đêm · {formatVnd(result.subtotal)} · Giữ mức giảm ban đầu</Text>
              <Text style={s.title}>
                {result.delta < 0 ? 'Hoàn lại ' : result.delta > 0 ? 'Trả thêm ' : 'Chênh lệch '}
                {formatVnd(Math.abs(result.delta))}
              </Text>
              {result.status === 'QUOTE' && (
                <LiveButton
                  title={
                    result.delta > 0
                      ? 'Giữ phòng và thanh toán thêm'
                      : result.delta < 0
                        ? 'Gửi yêu cầu đổi và hoàn tiền'
                        : 'Xác nhận đổi'
                  }
                  disabled={busy}
                  onPress={() =>
                    void perform(async () => {
                      const v = await api.submit(selection, result);
                      setResult(v);
                      onChanged?.();
                      await refreshBookings();
                    })
                  }
                />
              )}
              {result.status === 'APPLIED' && <Text style={s.title}>Đã cập nhật lịch ở.</Text>}
              {result.status === 'REFUND_PENDING' && (
                <Text style={s.body}>Đang chờ xác nhận hoàn tiền. Lịch ở hiện tại vẫn còn hiệu lực.</Text>
              )}
              {result.payment && (
                <>
                  <Text selectable style={s.body}>
                    {result.payment.receivingBankCode} · {result.payment.receivingAccountNumber}
                    {'\n'}Nội dung chuyển khoản {result.payment.paymentCode}
                    {'\n'}Hạn thanh toán {new Date(result.expiresAt!).toLocaleString('vi-VN')}
                  </Text>
                  {!!result.payment.qrImageUrl && (
                    <Image
                      accessibilityLabel="QR thanh toán chênh lệch"
                      source={{ uri: result.payment.qrImageUrl }}
                      style={{ width: 200, height: 200, alignSelf: 'center' }}
                    />
                  )}
                </>
              )}
              {pending && (
                <LiveButton title="Kiểm tra trạng thái" disabled={busy} onPress={() => void perform(load)} />
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  panel: { padding: 16, gap: 12, backgroundColor: c.bgSurface, borderRadius: 18 },
  option: { padding: 14, borderWidth: 1, borderColor: c.borderLight, borderRadius: 12 },
  title: { color: c.textPrimary, fontSize: 16, fontFamily: TYPOGRAPHY.families.bold },
  body: { color: c.textMuted, fontSize: 14, lineHeight: 22 },
});
