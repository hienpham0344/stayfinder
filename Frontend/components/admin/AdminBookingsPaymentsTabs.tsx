import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { AppTextInput as TextInput } from '../ui/AppTextInput';
import { useSessionPage } from '../dashboard/useSessionResource';
import { LoadingSkeleton, RefreshStatus } from '../ui/AsyncFeedback';
import { formatVnd } from '../live/LiveUi';
import { stayApi, type ManagementBooking, type ManagementPayment } from '../../services/api';
import {
  ADMIN_BOOKING_STATUS_FILTERS,
  ADMIN_PAYMENT_STATUS_FILTERS,
  adminBookingStatusBadge,
  adminPaymentStatusBadge,
} from '../../utils/frontendFlows';
import { AdminPagination, adminStyles as s, formatAdminTimestamp } from './adminSharedStyles';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function AdminBookingsTab({ token }: { token: string | null }) {
  const [status, setStatus] = useState<string>('ALL');
  const [serverUserId, setServerUserId] = useState('');
  const [appliedUserId, setAppliedUserId] = useState('');
  const [pageFilter, setPageFilter] = useState('');
  const [page, setPage] = useState(0);

  const load = useCallback(
    (tok: string, p: number) =>
      stayApi.adminBookings(tok, p, status === 'ALL' ? undefined : status, appliedUserId || undefined),
    [status, appliedUserId],
  );
  const resource = useSessionPage(token, page, load, setPage);
  const term = pageFilter.trim().toLowerCase();
  const visible: ManagementBooking[] = (resource.data?.content ?? []).filter((item) =>
    !term
    || item.id.toLowerCase().includes(term)
    || item.userId.toLowerCase().includes(term)
    || (item.promotionCode ?? '').toLowerCase().includes(term));

  const applyServerFilter = () => {
    const trimmed = serverUserId.trim();
    setAppliedUserId(!trimmed || UUID_RE.test(trimmed) || !trimmed.includes(' ') ? trimmed : '');
    setPage(0);
  };

  return (
    <View style={s.cardContainer}>
      <View style={s.filterBar}>
        <View style={s.tabsRow}>
          {ADMIN_BOOKING_STATUS_FILTERS.map((f) => {
            const selected = status === f.value;
            return (
              <Pressable
                key={f.value}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => { setPage(0); setStatus(f.value); }}
                style={[s.chip, selected && s.chipActive]}
              >
                <Text style={[s.chipText, selected && s.chipTextActive]}>{f.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={s.filterBar}>
        <View style={[s.actionRow, { flex: 1, minWidth: 240 }]}>
          <TextInput
            value={serverUserId}
            onChangeText={setServerUserId}
            placeholder="Tìm trên máy chủ theo User ID (UUID)…"
            placeholderTextColor="#6B7280"
            style={[s.input, { flex: 1 }]}
          />
          <Pressable accessibilityRole="button" onPress={applyServerFilter} style={s.secondaryBtn}>
            <Text style={s.secondaryBtnText}>Tìm Server</Text>
          </Pressable>
        </View>
        <TextInput
          value={pageFilter}
          onChangeText={setPageFilter}
          placeholder="Lọc nhanh mã đơn / khuyến mãi trong trang hiện tại…"
          placeholderTextColor="#6B7280"
          style={[s.input, { flex: 1, minWidth: 240 }]}
        />
      </View>

      {!!resource.error && (
        <View style={s.errorBanner}>
          <Text accessibilityRole="alert" style={s.errorText}>{resource.error}</Text>
          <Pressable accessibilityRole="button" onPress={resource.refresh} style={s.secondaryBtn}>
            <Text style={s.secondaryBtnText}>Thử lại</Text>
          </Pressable>
        </View>
      )}
      {resource.refreshing && <RefreshStatus light label="Đang cập nhật đơn đặt phòng…" />}
      {resource.loading ? (
        <LoadingSkeleton light label="Đang tải danh sách đơn đặt phòng…" />
      ) : visible.length === 0 ? (
        <View style={s.emptyBox}>
          <Text style={s.emptyTitle}>Chưa có đơn đặt phòng phù hợp</Text>
          <Text style={s.emptySubtitle}>Thử đổi bộ lọc trạng thái máy chủ hoặc từ khóa lọc nhanh.</Text>
        </View>
      ) : (
        <View style={s.listStack}>
          {visible.map((booking) => {
            const badge = adminBookingStatusBadge(booking.status);
            return (
              <View key={booking.id} style={s.itemCard}>
                <View style={s.itemHeader}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text selectable style={s.itemTitle}>Mã đơn: {booking.id}</Text>
                    <Text selectable style={s.itemMeta}>Khách hàng (User ID): {booking.userId}</Text>
                  </View>
                  <View style={[s.badge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
                    <Text style={[s.badgeText, { color: badge.text }]}>{badge.label}</Text>
                  </View>
                </View>
                <View style={s.metricsGrid}>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Tổng thanh toán</Text><Text style={s.metricPrimary}>{formatVnd(booking.totalPrice)}</Text></View>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Tiền phòng gốc</Text><Text style={s.metricValue}>{formatVnd(booking.subtotal)}</Text></View>
                  <View style={s.metricBlock}>
                    <Text style={s.metricLabel}>Giảm giá</Text>
                    <Text style={s.metricValue}>
                      {booking.discountAmount > 0 ? `−${formatVnd(booking.discountAmount)}` : '0 ₫'}
                      {booking.promotionCode ? ` (${booking.promotionCode})` : ''}
                    </Text>
                  </View>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Tạo lúc</Text><Text style={s.metricValue}>{formatAdminTimestamp(booking.createdAt)}</Text></View>
                </View>
                {booking.status === 'PENDING' && booking.expiresAt && <Text style={s.noteText}>Giữ phòng đến: {formatAdminTimestamp(booking.expiresAt)}</Text>}
                {!!booking.cancellationReason && <Text style={s.noteText}>Lý do hủy: {booking.cancellationReason}</Text>}
                {!!booking.completionDeferredUntil && (
                  <Text style={s.noteText}>Hoãn hoàn tất đến: {formatAdminTimestamp(booking.completionDeferredUntil)}{booking.completionDeferralReason ? ` · ${booking.completionDeferralReason}` : ''}</Text>
                )}
              </View>
            );
          })}
        </View>
      )}
      <AdminPagination page={page} totalPages={resource.data?.totalPages ?? 0} pageSize={20} disabled={resource.loading} onPage={setPage} />
    </View>
  );
}

export function AdminPaymentsTab({ token }: { token: string | null }) {
  const [status, setStatus] = useState<string>('ALL');
  const [serverBookingId, setServerBookingId] = useState('');
  const [appliedBookingId, setAppliedBookingId] = useState('');
  const [pageFilter, setPageFilter] = useState('');
  const [page, setPage] = useState(0);

  const load = useCallback(
    (tok: string, p: number) =>
      stayApi.adminPayments(tok, p, status === 'ALL' ? undefined : status, appliedBookingId || undefined),
    [status, appliedBookingId],
  );
  const resource = useSessionPage(token, page, load, setPage);
  const term = pageFilter.trim().toLowerCase();
  const visible: ManagementPayment[] = (resource.data?.content ?? []).filter((item) =>
    !term
    || item.id.toLowerCase().includes(term)
    || item.bookingId.toLowerCase().includes(term)
    || (item.transactionId ?? '').toLowerCase().includes(term));

  return (
    <View style={s.cardContainer}>
      <View style={s.tabsRow}>
        {ADMIN_PAYMENT_STATUS_FILTERS.map((f) => {
          const selected = status === f.value;
          return (
            <Pressable
              key={f.value}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => { setPage(0); setStatus(f.value); }}
              style={[s.chip, selected && s.chipActive]}
            >
              <Text style={[s.chipText, selected && s.chipTextActive]}>{f.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={s.filterBar}>
        <View style={[s.actionRow, { flex: 1, minWidth: 240 }]}>
          <TextInput
            value={serverBookingId}
            onChangeText={setServerBookingId}
            placeholder="Tìm trên máy chủ theo Booking ID…"
            placeholderTextColor="#6B7280"
            style={[s.input, { flex: 1 }]}
          />
          <Pressable accessibilityRole="button" onPress={() => { setAppliedBookingId(serverBookingId.trim()); setPage(0); }} style={s.secondaryBtn}>
            <Text style={s.secondaryBtnText}>Tìm Server</Text>
          </Pressable>
        </View>
        <TextInput
          value={pageFilter}
          onChangeText={setPageFilter}
          placeholder="Lọc nhanh mã thanh toán / mã GD trong trang hiện tại…"
          placeholderTextColor="#6B7280"
          style={[s.input, { flex: 1, minWidth: 240 }]}
        />
      </View>

      {!!resource.error && (
        <View style={s.errorBanner}>
          <Text accessibilityRole="alert" style={s.errorText}>{resource.error}</Text>
          <Pressable accessibilityRole="button" onPress={resource.refresh} style={s.secondaryBtn}>
            <Text style={s.secondaryBtnText}>Thử lại</Text>
          </Pressable>
        </View>
      )}
      {resource.refreshing && <RefreshStatus light label="Đang cập nhật sổ cái thanh toán…" />}
      {resource.loading ? (
        <LoadingSkeleton light label="Đang tải sổ cái thanh toán…" />
      ) : visible.length === 0 ? (
        <View style={s.emptyBox}>
          <Text style={s.emptyTitle}>Chưa có giao dịch thanh toán phù hợp</Text>
          <Text style={s.emptySubtitle}>Các khoản thanh toán SePay và hoàn tiền (REFUNDED) xuất hiện tại đây.</Text>
        </View>
      ) : (
        <View style={s.listStack}>
          {visible.map((payment) => {
            const badge = adminPaymentStatusBadge(payment.status);
            return (
              <View key={payment.id} style={s.itemCard}>
                <View style={s.itemHeader}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text selectable style={s.itemTitle}>Mã thanh toán: {payment.id}</Text>
                    <Text selectable style={s.itemMeta}>Mã đơn: {payment.bookingId}</Text>
                  </View>
                  <View style={[s.badge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
                    <Text style={[s.badgeText, { color: badge.text }]}>{badge.label}</Text>
                  </View>
                </View>
                <View style={s.metricsGrid}>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Số tiền</Text><Text style={s.metricPrimary}>{formatVnd(payment.amount)}</Text></View>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Mã giao dịch cổng TT</Text><Text selectable style={s.metricValue}>{payment.transactionId || 'Chưa ghi nhận'}</Text></View>
                  <View style={s.metricBlock}><Text style={s.metricLabel}>Thời gian tạo</Text><Text style={s.metricValue}>{formatAdminTimestamp(payment.createdAt)}</Text></View>
                </View>
              </View>
            );
          })}
        </View>
      )}
      <AdminPagination page={page} totalPages={resource.data?.totalPages ?? 0} pageSize={20} disabled={resource.loading} onPage={setPage} />
    </View>
  );
}
