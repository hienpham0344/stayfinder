import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { AppTextInput as TextInput } from '../ui/AppTextInput';
import { Button } from '../ui/Button';
import { RADII, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import {
  ApiError, stayApi, suspensionRequest,
  type AdminSuspensionDecision, type AdminSuspensionImpact, type ManagementAccommodation,
} from '../../services/api';
import { formatVnd } from '../live/LiveUi';
import { useSessionPage, useSessionResource } from '../dashboard/useSessionResource';
import { AdminPagination } from './adminSharedStyles';

type Props = {
  accommodation: ManagementAccommodation;
  token: string;
  saving: boolean;
  onSaving: (busy: boolean) => void;
  onCompleted: () => void;
};

const decisions = [
  { id: 'KEEP', title: 'Giữ các đơn hiện có', description: 'Ngừng nhận đơn mới. Khách đã đặt vẫn lưu trú theo thỏa thuận.' },
  { id: 'TRANSFER', title: 'Chuyển chỗ nghỉ', description: 'Hệ thống kiểm tra và chọn phòng đủ điều kiện. Giữ nguyên tổng tiền đã thỏa thuận, không thu thêm hay hoàn chênh lệch.' },
  { id: 'CANCEL', title: 'Hủy đặt phòng', description: 'Hủy phần đặt phòng đang chờ. Với đơn đã xác nhận, tạo yêu cầu hoàn tiền để xử lý sau.' },
] as const;

function dateLabel(date: string) {
  return date.split('-').reverse().join('/');
}

export function AdminSuspensionReview(props: Props) {
  const { accommodation, token, saving } = props;
  const [open, setOpen] = useState(false);
  const load = useCallback((session: string) =>
    stayApi.adminAccommodationSuspensionImpact(accommodation.id, session), [accommodation.id]);
  const review = useSessionResource(open ? token : null, load);
  if (accommodation.status !== 'ACTIVE') return null;

  return (
    <View style={s.wrap}>
      <Button theme="light" variant="outline" disabled={saving}
        title={open ? 'Đóng xét duyệt' : 'Xem tác động tạm ngưng'}
        accessibilityLabel={`${open ? 'Đóng xét duyệt' : 'Xem tác động tạm ngưng'} · ${accommodation.name}`}
        onPress={() => setOpen(!open)} />
      {open && (review.loading || review.refreshing
        ? <Text accessibilityLiveRegion="polite" style={s.meta}>Đang kiểm tra các đơn đặt phòng…</Text>
        : review.error ? <View style={s.wrap}>
          <Text accessibilityRole="alert" style={s.error}>{review.error}</Text>
          <Button theme="light" variant="outline" title="Thử lại" onPress={review.refresh} disabled={saving} />
        </View>
        : review.data && <DecisionPanel {...props} impact={review.data} reload={review.refresh} />)}
    </View>
  );
}

function DecisionPanel({ impact, token, saving, onSaving, onCompleted, reload }: Props & {
  impact: AdminSuspensionImpact;
  reload: () => void;
}) {
  const [bookingPage, setBookingPage] = useState(0);
  const [decision, setDecision] = useState<AdminSuspensionDecision>();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const [page, setPage] = useState(0);
  const [replacementId, setReplacementId] = useState('');
  const load = useCallback((session: string, index: number) =>
    stayApi.adminAccommodations(session, index, 'ACTIVE'), []);
  const destinations = useSessionPage(decision === 'TRANSFER' ? token : null, page, load, setPage);
  const candidates = destinations.data?.content.filter(item =>
    item.status === 'ACTIVE' && item.id !== impact.accommodation.id) ?? [];
  const replacement = candidates.find(item => item.id === replacementId);
  const request = decision && suspensionRequest(impact, decision, reason, replacement);
  const bookings = impact.futureBookings;
  const pageSize = 4;

  const submit = async () => {
    if (!request || saving || submitting.current || error) return;
    submitting.current = true;
    onSaving(true);
    try {
      await stayApi.adminAccommodationSuspension(impact.accommodation.id, request, token);
      onCompleted();
    } catch (failure) {
      setError(failure instanceof ApiError && (failure.status === 409 || failure.code === 'CONCURRENT_UPDATE')
        ? 'Dữ liệu đã thay đổi. Hãy kiểm tra lại các đơn và phòng thay thế trước khi xác nhận.'
        : failure instanceof Error ? failure.message : 'Không thể xác nhận tạm ngưng.');
    } finally {
      submitting.current = false;
      onSaving(false);
    }
  };

  return (
    <View style={s.impactPanel}>
      <Text accessibilityRole="header" style={s.heading}>Đặt phòng bị ảnh hưởng</Text>
      {bookings.length === 0 ? <Text style={s.meta}>Không có đơn sắp tới bị ảnh hưởng.</Text> : <>
        <View style={s.summary}>
          <Text style={s.summaryText}>{bookings.length} đơn · {impact.affectedDetailCount} lượt đặt</Text>
          <Text style={s.summaryText}>Tạm tính {formatVnd(impact.affectedSubtotal)}</Text>
          <Text style={s.summaryText}>Sau ưu đãi {formatVnd(impact.affectedNetAmount)}</Text>
        </View>
        {bookings.slice(bookingPage * pageSize, (bookingPage + 1) * pageSize).map(booking => (
          <View key={booking.bookingId} style={s.bookingRow}>
            <Text selectable style={s.bookingTitle}>Đơn {booking.bookingId}</Text>
            <Text style={s.amount}>{booking.status.toLowerCase() === 'confirmed' ? 'Đã xác nhận' : 'Đang chờ'} · {formatVnd(booking.affectedNetAmount)}</Text>
            {booking.affectedDetails.map(detail => (
              <Text key={detail.detailId} style={s.meta}>
                {dateLabel(detail.checkIn)} – {dateLabel(detail.checkOut)} · {detail.guests} khách · {formatVnd(detail.netAmount)}
              </Text>
            ))}
          </View>
        ))}
        <AdminPagination page={bookingPage} pageSize={pageSize} totalPages={Math.ceil(bookings.length / pageSize)}
          disabled={saving} onPage={setBookingPage} />
      </>}
      <Text style={s.heading}>Tạm ngưng nhận đơn mới</Text>
      {decisions.filter(option => option.id === 'KEEP' || bookings.length > 0).map(option => (
        <Choice key={option.id} title={option.title} description={option.description}
          selected={decision === option.id} disabled={saving || !!error}
          onPress={() => { setDecision(option.id); setReplacementId(''); setPage(0); }} />
      ))}
      {decision === 'TRANSFER' && <View style={s.wrap}>
        <Text style={s.heading}>Chọn chỗ nghỉ thay thế</Text>
        <Text style={s.meta}>Danh sách gồm các chỗ nghỉ đang hoạt động. Hệ thống sẽ kiểm tra phòng trống khi xác nhận.</Text>
        {destinations.loading ? <Text style={s.meta}>Đang tải chỗ nghỉ…</Text>
          : destinations.error ? <>
            <Text accessibilityRole="alert" style={s.error}>{destinations.error}</Text>
            <Button theme="light" variant="outline" title="Thử lại" onPress={destinations.refresh} disabled={saving} />
          </> : candidates.length === 0 ? <Text style={s.meta}>Trang này không có chỗ nghỉ thay thế.</Text>
          : candidates.map(item => <Choice key={item.id} title={item.name} description={item.address}
            selected={replacementId === item.id} disabled={saving || !!error} onPress={() => setReplacementId(item.id)} />)}
        <AdminPagination page={page} totalPages={destinations.data?.totalPages ?? 0}
          disabled={saving || destinations.loading || !!error} onPage={next => { setReplacementId(''); setPage(next); }} />
      </View>}
      <Text style={s.label}>Lý do tạm ngưng (bắt buộc)</Text>
      <TextInput value={reason} onChangeText={setReason} editable={!saving && !error} multiline maxLength={1000}
        accessibilityLabel="Lý do tạm ngưng" placeholder="Nhập lý do tạm ngưng…" placeholderTextColor="#64748B" style={s.input} />
      {error ? <>
        <Text accessibilityRole="alert" style={s.error}>{error}</Text>
        <Button theme="light" variant="outline" title="Tải lại tác động" onPress={reload} disabled={saving} />
      </> : <>
        {decision && <Text style={s.meta}>{impact.accommodation.name} · {decisions.find(option => option.id === decision)?.title}{replacement ? ' → ' + replacement.name : ''}</Text>}
        <Button theme="light" title="Xác nhận tạm ngưng" loading={saving && submitting.current}
          disabled={saving || !request} onPress={() => void submit()} />
      </>}
    </View>
  );
}

function Choice({ title, description, selected, disabled, onPress }: {
  title: string; description: string; selected: boolean; disabled: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected, disabled }} disabled={disabled}
      onPress={onPress} style={[s.option, selected && s.optionSelected]}>
      <Text style={s.optionTitle}>{selected ? '●' : '○'}  {title}</Text>
      <Text style={s.meta}>{description}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { gap: SPACING.sm },
  impactPanel: { gap: SPACING.sm, padding: SPACING.md, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: RADII.md },
  heading: { color: '#0F172A', fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  summaryText: { color: '#3730A3', backgroundColor: '#EEF2FF', paddingHorizontal: 8, paddingVertical: 5, borderRadius: RADII.sm, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 12 },
  bookingRow: { gap: 3, padding: SPACING.sm, backgroundColor: '#FFFFFF', borderRadius: RADII.sm, borderWidth: 1, borderColor: '#E2E8F0' },
  bookingTitle: { color: '#0F172A', fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13 },
  amount: { color: '#0F766E', fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13 },
  meta: { color: '#475569', fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 21 },
  error: { color: '#B91C1C', fontFamily: TYPOGRAPHY.families.medium, fontSize: 12 },
  option: { minHeight: 48, backgroundColor: '#FFFFFF', padding: SPACING.md, borderRadius: RADII.sm, borderWidth: 1, borderColor: '#CBD5E1', gap: 2 },
  optionSelected: { borderColor: '#4F46E5', backgroundColor: '#EEF2FF' },
  optionTitle: { color: '#0F172A', fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13 },
  label: { color: '#0F172A', fontFamily: TYPOGRAPHY.families.semibold, fontSize: 12 },
  input: { backgroundColor: '#FFFFFF', minHeight: 88, padding: SPACING.sm, borderRadius: RADII.sm, borderWidth: 1, borderColor: '#94A3B8', color: '#0F172A', textAlignVertical: 'top' },
});
