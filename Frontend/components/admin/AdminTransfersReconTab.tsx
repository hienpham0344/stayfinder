import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { AppTextInput as TextInput } from '../ui/AppTextInput';
import { useSessionPage, useSessionResource } from '../dashboard/useSessionResource';
import { LoadingSkeleton, RefreshStatus } from '../ui/AsyncFeedback';
import { useAppNotice } from '../ui/AppNotice';
import { formatVnd } from '../live/LiveUi';
import { adminOpsApi, type PaymentTransferView, type ReconciliationRunView } from '../../services/adminOpsApi';
import { AdminPagination, adminStyles as s, formatAdminTimestamp } from './adminSharedStyles';

const DISPOSITIONS = [
  ['ALL', 'Tất cả giao dịch'],
  ['APPLIED', 'Đã khớp đơn'],
  ['EXCEPTION', 'Mở case bất thường'],
  ['DUPLICATE', 'Trùng lặp'],
  ['OBSERVED_ONLY', 'Chỉ ghi nhận (Observed)'],
  ['RECORDED', 'Đã tiếp nhận'],
] as const;

export function AdminTransfersReconTab({ token }: { token: string | null }) {
  const notify = useAppNotice();
  const [disposition, setDisposition] = useState<string>('ALL');
  const [paymentCodeInput, setPaymentCodeInput] = useState('');
  const [appliedCode, setAppliedCode] = useState('');
  const [transferPage, setTransferPage] = useState(0);
  const [runsPage, setRunsPage] = useState(0);
  const [runningRecon, setRunningRecon] = useState(false);
  const [reconError, setReconError] = useState('');

  const reconState = useSessionResource(token, adminOpsApi.reconciliationState);
  const loadRuns = useCallback((tok: string, p: number) => adminOpsApi.reconciliationRuns(tok, p), []);
  const reconRuns = useSessionPage(token, runsPage, loadRuns, setRunsPage);

  const loadTransfers = useCallback(
    (tok: string, p: number) =>
      adminOpsApi.paymentTransfers(tok, p, {
        disposition: disposition === 'ALL' ? undefined : disposition,
        paymentCode: appliedCode || undefined,
      }),
    [disposition, appliedCode],
  );
  const transfers = useSessionPage(token, transferPage, loadTransfers, setTransferPage);

  const triggerRecon = async () => {
    if (!token || runningRecon) return;
    setRunningRecon(true);
    setReconError('');
    try {
      await adminOpsApi.requestReconciliationRun({ from: null, to: null, advancesWatermark: true }, token);
      notify('Đã kích hoạt phiên đối soát giao dịch SePay.');
      reconState.refresh();
      reconRuns.refresh();
      transfers.refresh();
    } catch (failure) {
      setReconError(failure instanceof Error ? failure.message : 'Không thể kích hoạt phiên đối soát.');
    } finally {
      setRunningRecon(false);
    }
  };

  const transferItems: PaymentTransferView[] = transfers.data?.content ?? [];
  const runItems: ReconciliationRunView[] = reconRuns.data?.content ?? [];

  return (
    <View style={{ gap: 16 }}>
      <View style={s.cardContainer}>
        <View style={s.itemHeader}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.itemTitle}>Trạng thái bộ đối soát tự động (Payment Reconciliation)</Text>
            {reconState.data ? (
              <Text style={s.itemMeta}>
                Scope: {reconState.data.providerScope} · Chế độ: {reconState.data.mode} · Fence #{reconState.data.fence} · Watermark: {formatAdminTimestamp(reconState.data.watermarkAt)}
              </Text>
            ) : (
              <Text style={s.itemMeta}>Đang kiểm tra cấu hình đối soát…</Text>
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={!token || runningRecon}
            onPress={() => void triggerRecon()}
            style={[s.primaryBtn, (!token || runningRecon) && s.btnDisabled]}
          >
            <Text style={s.primaryBtnText}>{runningRecon ? 'Đang đối soát…' : 'Chạy đối soát ngay'}</Text>
          </Pressable>
        </View>

        {!!(reconError || reconState.error || reconRuns.error) && (
          <View style={s.errorBanner}>
            <Text accessibilityRole="alert" style={s.errorText}>{reconError || reconState.error || reconRuns.error}</Text>
          </View>
        )}

        {runItems.length > 0 && (
          <View style={{ gap: 6 }}>
            <Text style={s.metricLabel}>Lịch sử các lần chạy đối soát gần nhất</Text>
            {runItems.slice(0, 5).map((run) => (
              <View key={run.id} style={[s.itemCard, { padding: 10 }]}>
                <Text style={s.noteText}>
                  [{run.status}] Phiên {run.id} · Quét {run.seenCount} giao dịch · Hoàn tất: {formatAdminTimestamp(run.finishedAt ?? run.createdAt)}
                  {run.lastErrorCode ? ` · Lỗi: ${run.lastErrorCode}` : ''}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={s.cardContainer}>
        <Text style={s.itemTitle}>Sổ giao dịch chuyển khoản ngân hàng đến (Incoming Transfers)</Text>
        <View style={s.tabsRow}>
          {DISPOSITIONS.map(([val, label]) => {
            const selected = disposition === val;
            return (
              <Pressable
                key={val}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => { setTransferPage(0); setDisposition(val); }}
                style={[s.chip, selected && s.chipActive]}
              >
                <Text style={[s.chipText, selected && s.chipTextActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={s.actionRow}>
          <TextInput
            value={paymentCodeInput}
            onChangeText={setPaymentCodeInput}
            placeholder="Tìm trên máy chủ theo Mã thanh toán (VD: SF...)"
            placeholderTextColor="#6B7280"
            style={[s.input, { flex: 1, minWidth: 220 }]}
          />
          <Pressable accessibilityRole="button" onPress={() => { setAppliedCode(paymentCodeInput.trim()); setTransferPage(0); }} style={s.secondaryBtn}>
            <Text style={s.secondaryBtnText}>Tìm mã CK</Text>
          </Pressable>
        </View>

        {transfers.refreshing && <RefreshStatus light label="Đang cập nhật giao dịch chuyển khoản…" />}
        {transfers.loading ? (
          <LoadingSkeleton light label="Đang tải sổ giao dịch chuyển khoản…" />
        ) : transferItems.length === 0 ? (
          <View style={s.emptyBox}>
            <Text style={s.emptyTitle}>Chưa ghi nhận giao dịch chuyển khoản nào</Text>
            <Text style={s.emptySubtitle}>Mọi biến động từ Webhook SePay và bộ đối soát định kỳ đều được lưu tại đây.</Text>
          </View>
        ) : (
          <View style={s.listStack}>
            {transferItems.map((tx) => (
              <View key={tx.id} style={s.itemCard}>
                <View style={s.itemHeader}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text selectable style={s.itemTitle}>{tx.provider} · Tx {tx.providerTxId}</Text>
                    <Text selectable style={s.itemMeta}>Nguồn: {tx.source} · Mã TT: {tx.paymentCode || 'Không có'} · Ref: {tx.referenceCode || '—'}</Text>
                  </View>
                  <View style={[s.badge, { backgroundColor: tx.identityConflict ? '#FEF2F2' : '#EEF2FF', borderColor: tx.identityConflict ? '#FECACA' : '#C7D2FE' }]}>
                    <Text style={[s.badgeText, { color: tx.identityConflict ? '#B91C1C' : '#4648D4' }]}>
                      {tx.identityConflict ? 'XUNG ĐỘT ID' : (tx.disposition || 'RECEIVED')}
                    </Text>
                  </View>
                </View>
                <View style={s.metricsGrid}>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Số tiền nhận</Text><Text style={s.metricPrimary}>{formatVnd(tx.amount)}</Text></View>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Đã khớp vào đơn</Text><Text style={s.metricValue}>{tx.appliedAmount != null ? formatVnd(tx.appliedAmount) : '0 ₫'}</Text></View>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Payment ID khớp</Text><Text selectable style={s.metricValue}>{tx.matchedPaymentId || '—'}</Text></View>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Thời gian nhận</Text><Text style={s.metricValue}>{formatAdminTimestamp(tx.occurredAt ?? tx.createdAt)}</Text></View>
                </View>
              </View>
            ))}
          </View>
        )}
        <AdminPagination page={transferPage} totalPages={transfers.data?.totalPages ?? 0} pageSize={20} disabled={transfers.loading} onPage={setTransferPage} />
      </View>
    </View>
  );
}
