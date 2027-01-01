import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { AppTextInput as TextInput } from '../ui/AppTextInput';
import { useSessionPage } from '../dashboard/useSessionResource';
import { LoadingSkeleton, RefreshStatus } from '../ui/AsyncFeedback';
import { useAppNotice } from '../ui/AppNotice';
import { formatVnd } from '../live/LiveUi';
import {
  adminOpsApi,
  createAdminRequestId,
  type PaymentAnomalyCaseDetail,
  type PaymentAnomalyCaseView,
  type PaymentCaseAction,
} from '../../services/adminOpsApi';
import { AdminPagination, adminStyles as s, clearReasonById, formatAdminTimestamp, updateReasonsById } from './adminSharedStyles';

const CASE_STATUSES = [
  ['ALL', 'Mọi trạng thái'],
  ['OPEN', 'Đang mở'],
  ['REFUND_PENDING', 'Chờ hoàn tiền'],
  ['REFUNDED', 'Đã hoàn tiền'],
  ['RESOLVED_MANUAL', 'Đã xử lý thủ công'],
  ['APPLIED_TO_PAYMENT', 'Đã gán thanh toán'],
  ['DISMISSED', 'Đã bỏ qua'],
  ['LEGACY_REVIEW', 'Cần rà soát cũ'],
] as const;

const REASON_LABELS: Record<string, string> = {
  BOOKING_STAY_REFUND: 'Hoàn tiền do thay đổi kỳ lưu trú',
  BOOKING_CANCELLED_REFUND: 'Khách hủy đơn đã thanh toán (Cần hoàn tiền)',
  UNDERPAID: 'Chuyển khoản thiếu tiền',
  OVERPAID: 'Chuyển khoản thừa tiền',
  UNMATCHED: 'Không khớp mã thanh toán',
  UNMATCHED_PAYMENT_CODE: 'Không khớp mã thanh toán',
  LATE_PAYMENT: 'Thanh toán sau khi hết hạn giữ chỗ',
  BOOKING_CONFIRMATION_BLOCKED: 'Không thể xác nhận phòng (Cần hoàn tiền)',
  DUPLICATE_PAYMENT: 'Thanh toán trùng lặp cho đơn đã thu tiền',
  TRANSACTION_REUSED: 'Mã giao dịch ngân hàng bị tái sử dụng',
  IDENTITY_CONFLICT: 'Xung đột định danh giao dịch',
};

export function AdminAnomaliesTab({ token }: { token: string | null }) {
  const notify = useAppNotice();
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [bookingIdInput, setBookingIdInput] = useState('');
  const [appliedBookingId, setAppliedBookingId] = useState('');
  const [page, setPage] = useState(0);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [evidenceById, setEvidenceById] = useState<Record<string, string>>({});
  const [detailsById, setDetailsById] = useState<Record<string, PaymentAnomalyCaseDetail>>({});
  const [loadingDetailId, setLoadingDetailId] = useState('');
  const [busyId, setBusyId] = useState('');
  const [actionError, setActionError] = useState('');

  const load = useCallback(
    (tok: string, p: number) =>
      adminOpsApi.paymentAnomalies(tok, p, {
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        bookingId: appliedBookingId || undefined,
      }),
    [statusFilter, appliedBookingId],
  );
  const resource = useSessionPage(token, page, load, setPage);
  const items: PaymentAnomalyCaseView[] = resource.data?.content ?? [];

  const toggleDetail = async (id: string) => {
    if (!token) return;
    if (detailsById[id] && detailsById[id].caseView.version === items.find((item) => item.id === id)?.version) {
      setDetailsById((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      return;
    }
    setLoadingDetailId(id);
    setActionError('');
    try {
      const detail = await adminOpsApi.paymentAnomalyDetail(id, token);
      setDetailsById((prev) => ({ ...prev, [id]: detail }));
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Không thể tải chi tiết hồ sơ bất thường.');
    } finally {
      setLoadingDetailId('');
    }
  };

  const runAction = async (item: PaymentAnomalyCaseView, action: PaymentCaseAction) => {
    const note = (notesById[item.id] ?? '').trim();
    const evidence = (evidenceById[item.id] ?? '').trim();
    if (!token || busyId || !note || (action === 'RESOLVE_MANUAL' && !evidence)) return;
    setBusyId(item.id);
    setActionError('');
    try {
      await adminOpsApi.paymentAnomalyAction(
        item.id,
        {
          requestId: createAdminRequestId(),
          expectedVersion: item.version,
          action,
          note: note.slice(0, 255),
          evidenceReference: evidence ? evidence.slice(0, 255) : null,
        },
        token,
      );
      setNotesById((prev) => clearReasonById(prev, item.id));
      setEvidenceById((prev) => clearReasonById(prev, item.id));
      notify('Đã cập nhật trạng thái hồ sơ đối soát.');
      resource.refresh();
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Không thể cập nhật hồ sơ.');
    } finally {
      setBusyId('');
    }
  };

  const openRefund = async (item: PaymentAnomalyCaseView) => {
    const note = (notesById[item.id] ?? '').trim();
    if (!token || busyId || !note) return;
    setBusyId(item.id);
    setActionError('');
    try {
      await adminOpsApi.createRefund(
        item.id,
        {
          requestId: createAdminRequestId(),
          expectedVersion: item.version,
          note: note.slice(0, 255),
          evidenceReference: (evidenceById[item.id] ?? '').trim() || null,
        },
        token,
      );
      setNotesById((prev) => clearReasonById(prev, item.id));
      notify('Đã tạo yêu cầu hoàn tiền sang tab Hoàn tiền.');
      resource.refresh();
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Không thể tạo yêu cầu hoàn tiền.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <View style={s.cardContainer}>
      <View style={s.tabsRow}>
        {CASE_STATUSES.map(([val, label]) => {
          const selected = statusFilter === val;
          return (
            <Pressable
              key={val}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => { setPage(0); setStatusFilter(val); }}
              style={[s.chip, selected && s.chipActive]}
            >
              <Text style={[s.chipText, selected && s.chipTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={s.actionRow}>
        <TextInput
          value={bookingIdInput}
          onChangeText={setBookingIdInput}
          placeholder="Tìm trên máy chủ theo Booking ID…"
          placeholderTextColor="#6B7280"
          style={[s.input, { flex: 1, minWidth: 220 }]}
        />
        <Pressable accessibilityRole="button" onPress={() => { setAppliedBookingId(bookingIdInput.trim()); setPage(0); }} style={s.secondaryBtn}>
          <Text style={s.secondaryBtnText}>Lọc theo đơn</Text>
        </Pressable>
      </View>

      {!!(actionError || resource.error) && (
        <View style={s.errorBanner}>
          <Text accessibilityRole="alert" style={s.errorText}>{actionError || resource.error}</Text>
          <Pressable accessibilityRole="button" onPress={() => { setActionError(''); resource.refresh(); }} style={s.secondaryBtn}>
            <Text style={s.secondaryBtnText}>Thử lại</Text>
          </Pressable>
        </View>
      )}

      {resource.refreshing && <RefreshStatus light label="Đang làm mới hồ sơ bất thường…" />}
      {resource.loading ? (
        <LoadingSkeleton light label="Đang tải danh sách bất thường thanh toán…" />
      ) : items.length === 0 ? (
        <View style={s.emptyBox}>
          <Text style={s.emptyTitle}>Không có hồ sơ bất thường thanh toán</Text>
          <Text style={s.emptySubtitle}>Các giao dịch hủy đơn hoàn tiền, chuyển thừa/thiếu hoặc sai mã sẽ hiển thị tại đây.</Text>
        </View>
      ) : (
        <View style={s.listStack}>
          {items.map((item) => {
            const detail = detailsById[item.id]?.caseView.version === item.version ? detailsById[item.id] : undefined;
            const note = notesById[item.id] ?? '';
            const evidence = evidenceById[item.id] ?? '';
            const hasRefundDue = item.refundDueAmount > 0;
            const identityConflict = detail?.transfer?.identityConflict === true || item.caseReason === 'IDENTITY_CONFLICT';
            const busy = busyId === item.id;
            const validNote = note.trim().length > 0 && note.trim().length <= 255;
            const validEvidence = evidence.trim().length > 0 && evidence.trim().length <= 255;

            return (
              <View key={item.id} style={s.itemCard}>
                <View style={s.itemHeader}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text selectable style={s.itemTitle}>{REASON_LABELS[item.caseReason] ?? item.caseReason}</Text>
                    <Text selectable style={s.itemMeta}>
                      Case ID: {item.id}{item.bookingId ? ` · Đơn: ${item.bookingId}` : ''}
                    </Text>
                  </View>
                  <View style={[s.badge, { backgroundColor: '#FEF3C7', borderColor: '#FDE68A' }]}>
                    <Text style={[s.badgeText, { color: '#B45309' }]}>{item.caseStatus}</Text>
                  </View>
                </View>

                <View style={s.metricsGrid}>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Giá trị ghi nhận</Text><Text style={s.metricPrimary}>{formatVnd(item.amount)}</Text></View>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Cần hoàn trả</Text><Text style={[s.metricPrimary, hasRefundDue && { color: '#B91C1C' }]}>{formatVnd(item.refundDueAmount)}</Text></View>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Mã GD</Text><Text selectable style={s.metricValue}>{item.transactionId || '—'}</Text></View>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Tạo lúc</Text><Text style={s.metricValue}>{formatAdminTimestamp(item.createdAt)}</Text></View>
                </View>

                <Pressable accessibilityRole="button" onPress={() => void toggleDetail(item.id)} style={[s.secondaryBtn, { alignSelf: 'flex-start' }]}>
                  {loadingDetailId === item.id ? <ActivityIndicator size="small" color="#4648D4" /> : (
                    <Text style={s.secondaryBtnText}>{detail ? 'Ẩn chi tiết đối soát ▲' : 'Xem chi tiết & lịch sử sự kiện ▼'}</Text>
                  )}
                </Pressable>

                {detail && (
                  <View style={{ gap: 4, padding: 10, borderRadius: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB' }}>
                    {detail.transfer && (
                      <Text style={s.noteText}>
                        Giao dịch đến: {detail.transfer.provider} · Tx {detail.transfer.providerTxId} · Mã CK: {detail.transfer.paymentCode || 'Không có'}
                        {detail.transfer.identityConflict ? ' · ⚠ XUNG ĐỘT ĐỊNH DANH (identityConflict)' : ''}
                      </Text>
                    )}
                    {detail.refund && (
                      <Text style={s.noteText}>
                        Yêu cầu hoàn tiền: {detail.refund.id} · Trạng thái {detail.refund.status} · {formatVnd(detail.refund.amount)}
                      </Text>
                    )}
                    {detail.events.map((ev) => (
                      <Text key={ev.id} style={s.itemMeta}>
                        [{formatAdminTimestamp(ev.createdAt)}] {ev.action}: {ev.resolutionNote || '—'}
                        {ev.actorId && ` · Quản trị viên ${ev.actorId}`}
                        {ev.refundReference && ` · Mã giao dịch ${ev.refundReference}`}
                      </Text>
                    ))}
                  </View>
                )}

                {item.caseStatus === 'REFUND_PENDING' && (
                  <Text style={s.noteText}>Tiếp tục duyệt và đối chiếu trong tab Hoàn tiền.</Text>
                )}
                {item.caseStatus === 'OPEN' && (
                  <View style={{ gap: 8 }}>
                    <TextInput
                      value={note}
                      onChangeText={(val) => setNotesById((prev) => updateReasonsById(prev, item.id, val))}
                      placeholder="Ghi chú xử lý / căn cứ hoàn tiền (bắt buộc, tối đa 255 ký tự)…"
                      placeholderTextColor="#6B7280"
                      maxLength={255}
                      editable={!busy}
                      style={s.input}
                    />
                    <TextInput
                      value={evidence}
                      onChangeText={(val) => setEvidenceById((prev) => updateReasonsById(prev, item.id, val))}
                      placeholder="Mã chứng từ / biên lai đối chiếu (bắt buộc khi Xử lý thủ công)…"
                      placeholderTextColor="#6B7280"
                      maxLength={255}
                      editable={!busy}
                      style={s.input}
                    />
                    {identityConflict && (
                      <Text style={[s.noteText, { color: '#B91C1C' }]}>
                        Giao dịch này đang bị đánh dấu xung đột định danh (identityConflict) nên tạm khóa tạo lệnh hoàn tiền tự động.
                      </Text>
                    )}
                    <View style={s.actionRow}>
                      {hasRefundDue && (
                        <Pressable
                          accessibilityRole="button"
                          disabled={!validNote || busy || identityConflict}
                          onPress={() => void openRefund(item)}
                          style={[s.primaryBtn, (!validNote || busy || identityConflict) && s.btnDisabled]}
                        >
                          <Text style={s.primaryBtnText}>Tạo yêu cầu hoàn tiền ({formatVnd(item.refundDueAmount)})</Text>
                        </Pressable>
                      )}
                      <Pressable
                        accessibilityRole="button"
                        disabled={!validNote || !validEvidence || busy}
                        onPress={() => void runAction(item, 'RESOLVE_MANUAL')}
                        style={[s.secondaryBtn, (!validNote || !validEvidence || busy) && s.btnDisabled]}
                      >
                        <Text style={s.secondaryBtnText}>Đánh dấu đã xử lý thủ công</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={!validNote || busy || hasRefundDue}
                        onPress={() => void runAction(item, 'DISMISS')}
                        style={[s.dangerBtn, (!validNote || busy || hasRefundDue) && s.btnDisabled]}
                      >
                        <Text style={s.primaryBtnText}>{hasRefundDue ? 'Không thể bỏ qua (còn nợ hoàn)' : 'Bỏ qua case'}</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}
      <AdminPagination page={page} totalPages={resource.data?.totalPages ?? 0} pageSize={20} disabled={resource.loading || !!busyId} onPage={setPage} />
    </View>
  );
}
