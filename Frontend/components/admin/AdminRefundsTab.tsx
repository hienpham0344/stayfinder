import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { AppTextInput as TextInput } from '../ui/AppTextInput';
import { useSessionPage } from '../dashboard/useSessionResource';
import { LoadingSkeleton, RefreshStatus } from '../ui/AsyncFeedback';
import { useAppNotice } from '../ui/AppNotice';
import { formatVnd } from '../live/LiveUi';
import { adminOpsApi, createAdminRequestId, type PaymentRefundView } from '../../services/adminOpsApi';
import { AdminPagination, adminStyles as s, clearReasonById, formatAdminTimestamp, updateReasonsById } from './adminSharedStyles';

const REFUND_STATUSES = [
  ['ALL', 'Tất cả'],
  ['PENDING', 'Chờ hoàn tất'],
  ['SUCCEEDED', 'Đã hoàn tiền'],
  ['FAILED', 'Thất bại'],
] as const;

export function AdminRefundsTab({ token }: { token: string | null }) {
  const notify = useAppNotice();
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [page, setPage] = useState(0);
  const [refsById, setRefsById] = useState<Record<string, string>>({});
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState('');
  const [actionError, setActionError] = useState('');

  const load = useCallback(
    (tok: string, p: number) =>
      adminOpsApi.paymentRefunds(tok, p, statusFilter === 'ALL' ? undefined : statusFilter),
    [statusFilter],
  );
  const resource = useSessionPage(token, page, load, setPage);
  const items: PaymentRefundView[] = resource.data?.content ?? [];

  const confirmComplete = async (item: PaymentRefundView) => {
    const refundReference = (refsById[item.id] ?? '').trim();
    const note = (notesById[item.id] ?? '').trim();
    if (!token || busyId || !refundReference || !note) return;
    setBusyId(item.id);
    setActionError('');
    try {
      await adminOpsApi.completeRefund(
        item.id,
        {
          requestId: createAdminRequestId(),
          expectedVersion: item.version,
          refundReference: refundReference.slice(0, 255),
          note: note.slice(0, 255),
          evidenceReference: refundReference.slice(0, 255),
        },
        token,
      );
      setRefsById((prev) => clearReasonById(prev, item.id));
      setNotesById((prev) => clearReasonById(prev, item.id));
      notify('Đã xác nhận hoàn tất hoàn tiền và cập nhật trạng thái REFUNDED.');
      resource.refresh();
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Không thể xác nhận hoàn tiền.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <View style={s.cardContainer}>
      <View style={s.tabsRow}>
        {REFUND_STATUSES.map(([val, label]) => {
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

      {!!(actionError || resource.error) && (
        <View style={s.errorBanner}>
          <Text accessibilityRole="alert" style={s.errorText}>{actionError || resource.error}</Text>
          <Pressable accessibilityRole="button" onPress={() => { setActionError(''); resource.refresh(); }} style={s.secondaryBtn}>
            <Text style={s.secondaryBtnText}>Thử lại</Text>
          </Pressable>
        </View>
      )}

      {resource.refreshing && <RefreshStatus light label="Đang làm mới danh sách hoàn tiền…" />}
      {resource.loading ? (
        <LoadingSkeleton light label="Đang tải danh sách yêu cầu hoàn tiền…" />
      ) : items.length === 0 ? (
        <View style={s.emptyBox}>
          <Text style={s.emptyTitle}>Chưa có yêu cầu hoàn tiền</Text>
          <Text style={s.emptySubtitle}>Các lệnh hoàn tiền được khởi tạo từ tab Đối soát & Bất thường sẽ xuất hiện tại đây.</Text>
        </View>
      ) : (
        <View style={s.listStack}>
          {items.map((refund) => {
            const refCode = refsById[refund.id] ?? '';
            const note = notesById[refund.id] ?? '';
            const isCompleted = refund.status === 'SUCCEEDED' || refund.status === 'COMPLETED';
            const isFailed = refund.status === 'FAILED';
            const busy = busyId === refund.id;
            const canSubmit = !isCompleted && !busy && refCode.trim().length > 0 && note.trim().length > 0;
            return (
              <View key={refund.id} style={s.itemCard}>
                <View style={s.itemHeader}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text selectable style={s.itemTitle}>Mã hoàn tiền: {refund.id}</Text>
                    <Text selectable style={s.itemMeta}>Hồ sơ bất thường (Anomaly ID): {refund.anomalyId}</Text>
                  </View>
                  <View
                    style={[
                      s.badge,
                      isCompleted
                        ? { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }
                        : isFailed
                          ? { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }
                          : { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
                    ]}
                  >
                    <Text style={[s.badgeText, { color: isCompleted ? '#047857' : isFailed ? '#B91C1C' : '#B45309' }]}>
                      {isCompleted ? 'Đã hoàn tất' : isFailed ? 'Thất bại' : 'Chờ chuyển hoàn'}
                    </Text>
                  </View>
                </View>

                <View style={s.metricsGrid}>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Số tiền hoàn</Text><Text style={s.metricPrimary}>{formatVnd(refund.amount)}</Text></View>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Mã tham chiếu NH</Text><Text selectable style={s.metricValue}>{refund.refundReference || 'Chưa cập nhật'}</Text></View>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Tạo lúc</Text><Text style={s.metricValue}>{formatAdminTimestamp(refund.createdAt)}</Text></View>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Hoàn tất lúc</Text><Text style={s.metricValue}>{formatAdminTimestamp(refund.settledAt)}</Text></View>
                </View>

                {!isCompleted && (
                  <View style={{ gap: 8 }}>
                    <TextInput
                      value={refCode}
                      onChangeText={(val) => setRefsById((prev) => updateReasonsById(prev, refund.id, val))}
                      placeholder="Mã giao dịch chuyển khoản hoàn tiền ngân hàng (bắt buộc)…"
                      placeholderTextColor="#6B7280"
                      maxLength={255}
                      editable={!busy}
                      style={s.input}
                    />
                    <TextInput
                      value={note}
                      onChangeText={(val) => setNotesById((prev) => updateReasonsById(prev, refund.id, val))}
                      placeholder="Ghi chú xác nhận hoàn tất hoàn tiền (bắt buộc, tối đa 255 ký tự)…"
                      placeholderTextColor="#6B7280"
                      maxLength={255}
                      editable={!busy}
                      style={s.input}
                    />
                    <Pressable
                      accessibilityRole="button"
                      disabled={!canSubmit}
                      onPress={() => void confirmComplete(refund)}
                      style={[s.primaryBtn, { alignSelf: 'flex-start' }, !canSubmit && s.btnDisabled]}
                    >
                      <Text style={s.primaryBtnText}>{busy ? 'Đang xác nhận…' : 'Xác nhận hoàn tất hoàn tiền'}</Text>
                    </Pressable>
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
