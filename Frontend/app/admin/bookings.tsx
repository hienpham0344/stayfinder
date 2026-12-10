import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/ui/AppText';
import { AppTextInput as TextInput } from '../../components/ui/AppTextInput';
import { useScreenLayout } from '../../components/ui/useScreenLayout';
import { useSessionPage } from '../../components/dashboard/useSessionResource';
import { LoadingSkeleton, RefreshStatus } from '../../components/ui/AsyncFeedback';
import { formatVnd } from '../../components/live/LiveUi';
import { CalendarCheck, CreditCard, Search } from '../../constants/icons';
import { TYPOGRAPHY } from '../../constants/tokens';
import { stayApi, type ManagementBooking, type ManagementPayment } from '../../services/api';
import { useLiveState } from '../../state/LiveState';
import {
  ADMIN_BOOKING_STATUS_FILTERS,
  ADMIN_PAYMENT_STATUS_FILTERS,
  adminBookingStatusBadge,
  adminPaymentStatusBadge,
} from '../../utils/frontendFlows';

type LedgerSection = 'BOOKINGS' | 'PAYMENTS';
type BookingStatusFilter = typeof ADMIN_BOOKING_STATUS_FILTERS[number]['value'];
type PaymentStatusFilter = typeof ADMIN_PAYMENT_STATUS_FILTERS[number]['value'];

const timestampFormatter = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function formatTimestamp(value: string | null | undefined): string {
  if (!value) return 'Chưa có';
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 'Chưa có' : timestampFormatter.format(parsed);
}

export default function AdminBookingsAndPaymentsScreen() {
  const { gutter } = useScreenLayout();
  const { token } = useLiveState();
  const [section, setSection] = useState<LedgerSection>('BOOKINGS');
  const [bookingStatus, setBookingStatus] = useState<BookingStatusFilter>('ALL');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatusFilter>('ALL');
  const [bookingPage, setBookingPage] = useState(0);
  const [paymentPage, setPaymentPage] = useState(0);
  const [pageFilterText, setPageFilterText] = useState('');

  const loadBookings = useCallback(
    (sessionToken: string, currentPage: number) =>
      stayApi.adminBookings(sessionToken, currentPage, bookingStatus === 'ALL' ? undefined : bookingStatus),
    [bookingStatus],
  );
  const loadPayments = useCallback(
    (sessionToken: string, currentPage: number) =>
      stayApi.adminPayments(sessionToken, currentPage, paymentStatus === 'ALL' ? undefined : paymentStatus),
    [paymentStatus],
  );

  const bookingsResource = useSessionPage(token, bookingPage, loadBookings, setBookingPage);
  const paymentsResource = useSessionPage(token, paymentPage, loadPayments, setPaymentPage);

  const activeResource = section === 'BOOKINGS' ? bookingsResource : paymentsResource;
  const activePage = section === 'BOOKINGS' ? bookingPage : paymentPage;
  const setActivePage = section === 'BOOKINGS' ? setBookingPage : setPaymentPage;
  const totalPages = activeResource.data?.totalPages ?? 0;

  const term = pageFilterText.trim().toLowerCase();
  const visibleBookings: ManagementBooking[] = (bookingsResource.data?.content ?? []).filter((item) =>
    !term
    || item.id.toLowerCase().includes(term)
    || item.userId.toLowerCase().includes(term)
    || (item.promotionCode ?? '').toLowerCase().includes(term),
  );
  const visiblePayments: ManagementPayment[] = (paymentsResource.data?.content ?? []).filter((item) =>
    !term
    || item.id.toLowerCase().includes(term)
    || item.bookingId.toLowerCase().includes(term)
    || (item.transactionId ?? '').toLowerCase().includes(term),
  );

  return (
    <ScrollView
      style={styles.scroll}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}
    >
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" style={styles.pageTitle}>Đơn đặt & Thanh toán</Text>
          <Text style={styles.pageSubtitle}>
            Tra cứu chỉ đọc danh sách đơn đặt phòng và sổ cái giao dịch thanh toán trên toàn hệ thống
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            bookingsResource.refresh();
            paymentsResource.refresh();
          }}
          style={styles.refreshBtn}
        >
          <Text style={styles.refreshBtnText}>Làm mới</Text>
        </Pressable>
      </View>

      {!token && (
        <Text style={styles.pageSubtitle}>Đăng nhập bằng tài khoản quản trị để xem đơn đặt và thanh toán.</Text>
      )}

      <View style={styles.sectionSwitchRow}>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: section === 'BOOKINGS' }}
          onPress={() => { setSection('BOOKINGS'); setPageFilterText(''); }}
          style={[styles.sectionTab, section === 'BOOKINGS' && styles.sectionTabActive]}
        >
          <CalendarCheck size={16} color={section === 'BOOKINGS' ? '#FFFFFF' : '#374151'} />
          <Text style={[styles.sectionTabText, section === 'BOOKINGS' && styles.sectionTabTextActive]}>
            Đơn đặt phòng{bookingsResource.data ? ` (${bookingsResource.data.totalElements})` : ''}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: section === 'PAYMENTS' }}
          onPress={() => { setSection('PAYMENTS'); setPageFilterText(''); }}
          style={[styles.sectionTab, section === 'PAYMENTS' && styles.sectionTabActive]}
        >
          <CreditCard size={16} color={section === 'PAYMENTS' ? '#FFFFFF' : '#374151'} />
          <Text style={[styles.sectionTabText, section === 'PAYMENTS' && styles.sectionTabTextActive]}>
            Sổ cái thanh toán{paymentsResource.data ? ` (${paymentsResource.data.totalElements})` : ''}
          </Text>
        </Pressable>
      </View>

      <View style={styles.filterBar}>
        <View style={styles.tabsRow}>
          {section === 'BOOKINGS'
            ? ADMIN_BOOKING_STATUS_FILTERS.map((filter) => {
                const selected = bookingStatus === filter.value;
                return (
                  <Pressable
                    key={filter.value}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      setBookingPage(0);
                      setBookingStatus(filter.value);
                    }}
                    style={[styles.tabButton, selected && styles.tabButtonActive]}
                  >
                    <Text style={[styles.tabText, selected && styles.tabTextActive]}>{filter.label}</Text>
                  </Pressable>
                );
              })
            : ADMIN_PAYMENT_STATUS_FILTERS.map((filter) => {
                const selected = paymentStatus === filter.value;
                return (
                  <Pressable
                    key={filter.value}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      setPaymentPage(0);
                      setPaymentStatus(filter.value);
                    }}
                    style={[styles.tabButton, selected && styles.tabButtonActive]}
                  >
                    <Text style={[styles.tabText, selected && styles.tabTextActive]}>{filter.label}</Text>
                  </Pressable>
                );
              })}
        </View>

        <View style={styles.searchWrapper}>
          <Search size={16} color="#9CA3AF" />
          <TextInput
            value={pageFilterText}
            onChangeText={setPageFilterText}
            accessibilityLabel="Lọc nhanh các mục trong trang hiện tại"
            placeholder={
              section === 'BOOKINGS'
                ? 'Lọc mã đơn / mã khách trong trang này…'
                : 'Lọc mã thanh toán / mã đơn / mã GD trong trang này…'
            }
            placeholderTextColor="#6B7280"
            style={styles.searchInput}
          />
        </View>
      </View>

      {!!activeResource.error && (
        <View style={styles.errorBanner}>
          <Text accessibilityRole="alert" style={styles.errorText}>{activeResource.error}</Text>
          <Pressable accessibilityRole="button" onPress={activeResource.refresh} style={styles.retryBtn}>
            <Text style={styles.retryBtnText}>Thử lại</Text>
          </Pressable>
        </View>
      )}

      {activeResource.refreshing && (
        <RefreshStatus
          light
          label={section === 'BOOKINGS' ? 'Đang cập nhật đơn đặt phòng…' : 'Đang cập nhật sổ cái thanh toán…'}
        />
      )}

      <View style={styles.cardContainer}>
        {!token || (activeResource.error && (activeResource.data?.content.length ?? 0) === 0) ? null : activeResource.loading ? (
          <LoadingSkeleton
            light
            label={section === 'BOOKINGS' ? 'Đang tải danh sách đơn đặt phòng…' : 'Đang tải sổ cái thanh toán…'}
          />
        ) : section === 'BOOKINGS' ? (
          visibleBookings.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>Chưa có đơn đặt phòng phù hợp</Text>
              <Text style={styles.emptySubtitle}>
                Thử chuyển bộ lọc trạng thái hoặc làm mới để kiểm tra dữ liệu mới nhất.
              </Text>
            </View>
          ) : (
            <View style={styles.listStack}>
              {visibleBookings.map((booking) => {
                const badge = adminBookingStatusBadge(booking.status);
                return (
                  <View key={booking.id} style={styles.itemCard}>
                    <View style={styles.itemHeader}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text selectable style={styles.itemTitle}>Mã đơn: {booking.id}</Text>
                        <Text selectable style={styles.itemMeta}>Khách hàng (User ID): {booking.userId}</Text>
                      </View>
                      <View style={[styles.badge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
                        <Text style={[styles.badgeText, { color: badge.text }]}>{badge.label}</Text>
                      </View>
                    </View>

                    <View style={styles.metricsGrid}>
                      <View style={styles.metricBlock}>
                        <Text style={styles.metricLabel}>Tổng thanh toán</Text>
                        <Text style={styles.metricPrimary}>{formatVnd(booking.totalPrice)}</Text>
                      </View>
                      <View style={styles.metricBlock}>
                        <Text style={styles.metricLabel}>Tiền phòng gốc</Text>
                        <Text style={styles.metricValue}>{formatVnd(booking.subtotal)}</Text>
                      </View>
                      <View style={styles.metricBlock}>
                        <Text style={styles.metricLabel}>Giảm giá</Text>
                        <Text style={styles.metricValue}>
                          {booking.discountAmount > 0 ? `−${formatVnd(booking.discountAmount)}` : '0 ₫'}
                          {booking.promotionCode ? ` (${booking.promotionCode})` : ''}
                        </Text>
                      </View>
                      <View style={styles.metricBlock}>
                        <Text style={styles.metricLabel}>Tạo lúc</Text>
                        <Text style={styles.metricValue}>{formatTimestamp(booking.createdAt)}</Text>
                      </View>
                    </View>

                    {booking.status === 'PENDING' && booking.expiresAt && (
                      <Text style={styles.noteText}>Giữ phòng đến: {formatTimestamp(booking.expiresAt)}</Text>
                    )}
                    {!!booking.cancellationReason && (
                      <Text style={styles.noteText}>Lý do hủy: {booking.cancellationReason}</Text>
                    )}
                    {!!booking.completionDeferredUntil && (
                      <Text style={styles.noteText}>
                        Hoãn hoàn tất đến: {formatTimestamp(booking.completionDeferredUntil)}
                        {booking.completionDeferralReason ? ` · ${booking.completionDeferralReason}` : ''}
                      </Text>
                    )}
                  </View>
                );
              })}
            </View>
          )
        ) : visiblePayments.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Chưa có giao dịch thanh toán phù hợp</Text>
            <Text style={styles.emptySubtitle}>
              Các khoản thanh toán SePay và lịch sử đối soát sẽ xuất hiện tại đây.
            </Text>
          </View>
        ) : (
          <View style={styles.listStack}>
            {visiblePayments.map((payment) => {
              const badge = adminPaymentStatusBadge(payment.status);
              return (
                <View key={payment.id} style={styles.itemCard}>
                  <View style={styles.itemHeader}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text selectable style={styles.itemTitle}>Mã thanh toán: {payment.id}</Text>
                      <Text selectable style={styles.itemMeta}>Mã đơn đặt phòng: {payment.bookingId}</Text>
                    </View>
                    <View style={[styles.badge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
                      <Text style={[styles.badgeText, { color: badge.text }]}>{badge.label}</Text>
                    </View>
                  </View>

                  <View style={styles.metricsGrid}>
                    <View style={styles.metricBlock}>
                      <Text style={styles.metricLabel}>Số tiền</Text>
                      <Text style={styles.metricPrimary}>{formatVnd(payment.amount)}</Text>
                    </View>
                    <View style={styles.metricBlock}>
                      <Text style={styles.metricLabel}>Mã giao dịch cổng TT</Text>
                      <Text selectable style={styles.metricValue}>{payment.transactionId || 'Chưa ghi nhận'}</Text>
                    </View>
                    <View style={styles.metricBlock}>
                      <Text style={styles.metricLabel}>Thời gian tạo</Text>
                      <Text style={styles.metricValue}>{formatTimestamp(payment.createdAt)}</Text>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {totalPages > 1 && (
          <View style={styles.paginationRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: activePage <= 0 || activeResource.loading }}
              disabled={activePage <= 0 || activeResource.loading}
              onPress={() => setActivePage(Math.max(0, activePage - 1))}
              style={[styles.pageBtn, (activePage <= 0 || activeResource.loading) && styles.pageBtnDisabled]}
            >
              <Text style={styles.pageBtnText}>Trang trước</Text>
            </Pressable>
            <Text style={styles.pageIndicator}>
              Trang {activePage + 1} / {totalPages}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: activePage + 1 >= totalPages || activeResource.loading }}
              disabled={activePage + 1 >= totalPages || activeResource.loading}
              onPress={() => setActivePage(activePage + 1)}
              style={[styles.pageBtn, (activePage + 1 >= totalPages || activeResource.loading) && styles.pageBtnDisabled]}
            >
              <Text style={styles.pageBtnText}>Trang sau</Text>
            </Pressable>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#F9FAFB' },
  content: { paddingVertical: 24, gap: 18 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  pageTitle: { fontFamily: TYPOGRAPHY.families.bold, fontSize: 24, lineHeight: 32, color: '#111827' },
  pageSubtitle: { fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20, color: '#6B7280', marginTop: 4 },
  refreshBtn: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshBtnText: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, color: '#111827' },
  sectionSwitchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  sectionTab: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTabActive: { backgroundColor: '#111827', borderColor: '#111827' },
  sectionTabText: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, color: '#374151' },
  sectionTabTextActive: { color: '#FFFFFF' },
  filterBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  tabsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tabButton: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabButtonActive: { backgroundColor: '#4648D4', borderColor: '#4648D4' },
  tabText: { fontFamily: TYPOGRAPHY.families.medium, fontSize: 13, color: '#4B5563' },
  tabTextActive: { color: '#FFFFFF', fontFamily: TYPOGRAPHY.families.semibold },
  searchWrapper: {
    minHeight: 48,
    minWidth: 240,
    flexGrow: 1,
    maxWidth: 420,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: 14,
    color: '#111827',
  },
  errorBanner: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  errorText: { flex: 1, fontFamily: TYPOGRAPHY.families.medium, fontSize: 14, color: '#B91C1C' },
  retryBtn: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13, color: '#B91C1C' },
  cardContainer: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    padding: 16,
    gap: 14,
  },
  emptyBox: { paddingVertical: 32, alignItems: 'center', gap: 6 },
  emptyTitle: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 16, color: '#111827' },
  emptySubtitle: { fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, color: '#6B7280', textAlign: 'center' },
  listStack: { gap: 12 },
  itemCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    padding: 14,
    gap: 10,
  },
  itemHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  itemTitle: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 15, lineHeight: 22, color: '#111827' },
  itemMeta: { fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, lineHeight: 18, color: '#6B7280', marginTop: 2 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1 },
  badgeText: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 12, lineHeight: 16 },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  metricBlock: { minWidth: 140, gap: 2 },
  metricLabel: { fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, color: '#6B7280' },
  metricPrimary: { fontFamily: TYPOGRAPHY.families.bold, fontSize: 16, color: '#111827' },
  metricValue: { fontFamily: TYPOGRAPHY.families.medium, fontSize: 14, color: '#1F2937' },
  noteText: { fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, color: '#4B5563' },
  paginationRow: {
    marginTop: 6,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  pageBtn: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageBtnDisabled: { opacity: 0.45 },
  pageBtnText: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13, color: '#111827' },
  pageIndicator: { fontFamily: TYPOGRAPHY.families.medium, fontSize: 13, color: '#4B5563' },
});
