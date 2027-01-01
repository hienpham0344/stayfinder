import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { useSessionPage } from '../dashboard/useSessionResource';
import { LoadingSkeleton, RefreshStatus } from '../ui/AsyncFeedback';
import { useAppNotice } from '../ui/AppNotice';
import { formatVnd } from '../live/LiveUi';
import {
  adminOpsApi,
  type AdminAuditLog,
  type QuarantinedBookingJob,
  type QuarantinedRewardJob,
} from '../../services/adminOpsApi';
import { AdminPagination, adminStyles as s, formatAdminTimestamp } from './adminSharedStyles';

export function AdminAuditJobsTab({ token }: { token: string | null }) {
  const notify = useAppNotice();
  const [bookingJobPage, setBookingJobPage] = useState(0);
  const [rewardJobPage, setRewardJobPage] = useState(0);
  const [auditPage, setAuditPage] = useState(0);
  const [busyKey, setBusyKey] = useState('');
  const [actionError, setActionError] = useState('');

  const loadBookingJobs = useCallback((tok: string, p: number) => adminOpsApi.quarantinedBookings(tok, p), []);
  const loadRewardJobs = useCallback((tok: string, p: number) => adminOpsApi.quarantinedRewards(tok, p), []);
  const loadAudits = useCallback((tok: string, p: number) => adminOpsApi.auditLogs(tok, p), []);

  const bookingJobs = useSessionPage(token, bookingJobPage, loadBookingJobs, setBookingJobPage);
  const rewardJobs = useSessionPage(token, rewardJobPage, loadRewardJobs, setRewardJobPage);
  const audits = useSessionPage(token, auditPage, loadAudits, setAuditPage);

  const requeue = async (kind: 'booking' | 'reward', bookingId: string) => {
    if (!token || busyKey) return;
    const key = `${kind}:${bookingId}`;
    setBusyKey(key);
    setActionError('');
    try {
      if (kind === 'booking') {
        await adminOpsApi.requeueBooking(bookingId, token);
        bookingJobs.refresh();
      } else {
        await adminOpsApi.requeueReward(bookingId, token);
        rewardJobs.refresh();
      }
      notify(`Đã đưa tác vụ của đơn ${bookingId} trở lại hàng đợi xử lý.`);
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Không thể đưa lại tác vụ vào hàng đợi.');
    } finally {
      setBusyKey('');
    }
  };

  const qBookings: QuarantinedBookingJob[] = bookingJobs.data?.content ?? [];
  const qRewards: QuarantinedRewardJob[] = rewardJobs.data?.content ?? [];
  const auditItems: AdminAuditLog[] = audits.data?.content ?? [];

  return (
    <View style={{ gap: 16 }}>
      {!!actionError && (
        <View style={s.errorBanner}>
          <Text accessibilityRole="alert" style={s.errorText}>{actionError}</Text>
        </View>
      )}

      <View style={s.cardContainer}>
        <Text style={s.itemTitle}>Hàng đợi lỗi: Vòng đời đơn đặt phòng (Quarantined Booking Jobs)</Text>
        {bookingJobs.loading ? (
          <LoadingSkeleton light label="Đang tải hàng đợi tác vụ đơn đặt phòng…" variant="compact" />
        ) : qBookings.length === 0 ? (
          <Text style={s.itemMeta}>Không có tác vụ vòng đời đơn đặt phòng nào bị cách ly (0 lỗi).</Text>
        ) : (
          <View style={s.listStack}>
            {qBookings.map((job) => (
              <View key={job.bookingId} style={s.itemCard}>
                <View style={s.itemHeader}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text selectable style={s.itemTitle}>Đơn: {job.bookingId} ({job.status})</Text>
                    <Text style={s.itemMeta}>Thử lại: {job.retryCount} lần · Cách ly lúc: {formatAdminTimestamp(job.quarantinedAt)}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    disabled={!!busyKey}
                    onPress={() => void requeue('booking', job.bookingId)}
                    style={[s.primaryBtn, !!busyKey && s.btnDisabled]}
                  >
                    <Text style={s.primaryBtnText}>{busyKey === `booking:${job.bookingId}` ? 'Đang xử lý…' : 'Đưa lại hàng đợi'}</Text>
                  </Pressable>
                </View>
                {!!job.lastError && <Text style={[s.noteText, { color: '#B91C1C' }]}>Lỗi gần nhất: {job.lastError}</Text>}
              </View>
            ))}
          </View>
        )}
        <AdminPagination page={bookingJobPage} totalPages={bookingJobs.data?.totalPages ?? 0} pageSize={20} disabled={bookingJobs.loading} onPage={setBookingJobPage} />
      </View>

      <View style={s.cardContainer}>
        <Text style={s.itemTitle}>Hàng đợi lỗi: Cộng điểm thưởng Outbox (Quarantined Rewards Outbox)</Text>
        {rewardJobs.loading ? (
          <LoadingSkeleton light label="Đang tải hàng đợi điểm thưởng…" variant="compact" />
        ) : qRewards.length === 0 ? (
          <Text style={s.itemMeta}>Không có tác vụ cộng điểm thưởng nào bị cách ly (0 lỗi).</Text>
        ) : (
          <View style={s.listStack}>
            {qRewards.map((job) => (
              <View key={job.bookingId} style={s.itemCard}>
                <View style={s.itemHeader}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text selectable style={s.itemTitle}>Đơn: {job.bookingId} · Giá trị {formatVnd(job.paidAmount)}</Text>
                    <Text style={s.itemMeta}>Thử lại: {job.retryCount} lần · Cách ly lúc: {formatAdminTimestamp(job.quarantinedAt)}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    disabled={!!busyKey}
                    onPress={() => void requeue('reward', job.bookingId)}
                    style={[s.primaryBtn, !!busyKey && s.btnDisabled]}
                  >
                    <Text style={s.primaryBtnText}>{busyKey === `reward:${job.bookingId}` ? 'Đang xử lý…' : 'Đưa lại hàng đợi'}</Text>
                  </Pressable>
                </View>
                {!!job.lastError && <Text style={[s.noteText, { color: '#B91C1C' }]}>Lỗi gần nhất: {job.lastError}</Text>}
              </View>
            ))}
          </View>
        )}
        <AdminPagination page={rewardJobPage} totalPages={rewardJobs.data?.totalPages ?? 0} pageSize={20} disabled={rewardJobs.loading} onPage={setRewardJobPage} />
      </View>

      <View style={s.cardContainer}>
        <Text style={s.itemTitle}>Nhật ký kiểm toán quản trị (Admin Audit Logs)</Text>
        {audits.refreshing && <RefreshStatus light label="Đang cập nhật nhật ký kiểm toán…" />}
        {audits.loading ? (
          <LoadingSkeleton light label="Đang tải nhật ký kiểm toán…" />
        ) : auditItems.length === 0 ? (
          <View style={s.emptyBox}>
            <Text style={s.emptyTitle}>Chưa có bản ghi kiểm toán</Text>
          </View>
        ) : (
          <View style={s.listStack}>
            {auditItems.map((log) => (
              <View key={log.id} style={s.itemCard}>
                <View style={s.itemHeader}>
                  <Text style={s.itemTitle}>{log.action} · {log.targetType}</Text>
                  <Text style={s.itemMeta}>{formatAdminTimestamp(log.createdAt)}</Text>
                </View>
                <Text selectable style={s.itemMeta}>Actor: {log.actorId || 'SYSTEM'} · Target ID: {log.targetId || '—'}</Text>
                {!!log.reason && <Text style={s.noteText}>Lý do / Ghi chú: {log.reason}</Text>}
              </View>
            ))}
          </View>
        )}
        <AdminPagination page={auditPage} totalPages={audits.data?.totalPages ?? 0} pageSize={20} disabled={audits.loading} onPage={setAuditPage} />
      </View>
    </View>
  );
}
