import { useScreenLayout } from '../../components/ui/useScreenLayout';
import { AppText as Text } from '../../components/ui/AppText';
import React, { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import {
  PARTNER_THEME,
  PartnerActionButton,
  PartnerBadge,
  PartnerBadgeTone,
  PartnerLoadState,
  PartnerPanel,
  PartnerScreen,
  PartnerStatCard,
  usePartnerResource,
} from '../../components/dashboard/PartnerWorkspace';
import { formatVnd } from '../../components/live/LiveUi';
import {
  ArrowRight,
  Building2,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  MapPin,
  Plus,
  TrendingUp,
  X,
} from '../../constants/icons';
import { TYPOGRAPHY } from '../../constants/tokens';
import { stayApi } from '../../services/api';
import { useLiveState } from '../../state/LiveState';

const number = new Intl.NumberFormat('vi-VN');
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

const BOOKING_META: Record<string, { label: string; tone: PartnerBadgeTone }> = {
  PENDING: { label: 'Chờ thanh toán', tone: 'warning' },
  CONFIRMED: { label: 'Đã xác nhận', tone: 'info' },
  COMPLETED: { label: 'Hoàn thành', tone: 'success' },
  CANCELLED: { label: 'Đã hủy', tone: 'danger' },
};

const PROPERTY_META: Record<string, { label: string; tone: PartnerBadgeTone }> = {
  ACTIVE: { label: 'Đang hoạt động', tone: 'success' },
  PENDING: { label: 'Chờ duyệt', tone: 'warning' },
  INACTIVE: { label: 'Ngừng hoạt động', tone: 'neutral' },
};

export default function PartnerOverviewScreen() {
  const { width, fontScale } = useScreenLayout();
  const stacked = width < 768 || fontScale >= 1.3;
  const { token, user } = useLiveState();
  const statistics = usePartnerResource(token, stayApi.partnerStatistics);
  const loadBookings = useCallback((t: string) => stayApi.partnerBookings(t, 0), []);
  const loadProperties = useCallback((t: string) => stayApi.partnerAccommodations(t, 0), []);
  const bookings = usePartnerResource(token, loadBookings);
  const properties = usePartnerResource(token, loadProperties);

  const stats = statistics.data;
  const recentBookings = bookings.data?.content.slice(0, 4) ?? [];
  const propertyList = properties.data?.content.slice(0, 4) ?? [];
  const activeCount = propertyList.filter((item) => item.status === 'ACTIVE').length;

  const refreshAll = () => {
    statistics.refresh();
    bookings.refresh();
    properties.refresh();
  };

  return (
    <PartnerScreen
      title="Tổng quan hoạt động"
      description={`Xin chào ${user?.fullName ?? 'Đối tác'} — theo dõi doanh thu, tình trạng đơn đặt phòng và chỗ nghỉ của bạn.`}
      action={
        <>
          <PartnerActionButton title="Làm mới" variant="secondary" onPress={refreshAll} />
          {!!token && <PartnerActionButton title="Thông báo" variant="secondary" onPress={() => router.push('/notifications')} />}
          {!!token && <PartnerActionButton title="Yêu cầu hỗ trợ" variant="secondary" onPress={() => router.push('/support')} />}
          <PartnerActionButton title="Đối soát tháng" variant="secondary" onPress={() => router.push('/partner/settlements')} />
          <PartnerActionButton
            title="Thêm chỗ nghỉ"
            icon={<Plus size={16} color="#FFFFFF" />}
            onPress={() => router.push('/partner/properties')}
          />
        </>
      }
    >
      <PartnerLoadState {...statistics} retry={statistics.refresh} />

      {stats && (
        <>
          <View style={styles.heroBanner}>
            <View style={styles.heroLeft}>
              <View style={styles.heroTag}>
                <TrendingUp size={14} color="#6EE7B7" />
                <Text style={styles.heroTagText}>Doanh thu đã ghi nhận</Text>
              </View>
              <Text style={styles.heroAmount}>{formatVnd(stats.receivedRevenue)}</Text>
              <Text style={styles.heroSub}>
                Từ {number.format(stats.totalBookings)} đơn đặt phòng{properties.data ? ` · ${activeCount}/${propertyList.length} chỗ nghỉ gần đây đang mở bán` : ''}
              </Text>
            </View>
            <View style={styles.heroActions}>
              <PartnerActionButton
                title="Quản lý đơn đặt phòng"
                variant="soft"
                icon={<ArrowRight size={15} color={PARTNER_THEME.primary} />}
                onPress={() => router.push('/partner/bookings')}
              />
              <PartnerActionButton
                title="Cập nhật bảng giá"
                variant="secondary"
                onPress={() => router.push('/partner/rooms')}
              />
            </View>
          </View>

          <View style={styles.kpiGrid}>
            <PartnerStatCard
              label="Tổng đơn đặt phòng"
              value={number.format(stats.totalBookings)}
              hint="Tất cả"
              icon={CalendarDays}
              tone="info"
            />
            <PartnerStatCard
              label="Chờ thanh toán"
              value={number.format(stats.pendingBookings)}
              hint="Cần theo dõi"
              icon={CalendarCheck}
              tone="warning"
            />
            <PartnerStatCard
              label="Đã hoàn thành"
              value={number.format(stats.completedBookings)}
              hint="Ổn định"
              icon={CheckCircle2}
              tone="success"
            />
            <PartnerStatCard
              label="Đơn đã hủy"
              value={number.format(stats.cancelledBookings)}
              hint="Tỉ lệ thấp"
              icon={X}
              tone="danger"
            />
          </View>
        </>
      )}

      <View style={[styles.splitGrid, stacked && styles.stack]}>
        <PartnerPanel
          style={[styles.splitMain, stacked && styles.stackItem]}
          heading="Đơn đặt phòng gần đây"
          subtitle="Cập nhật trạng thái mới nhất từ khách hàng"
          headerRight={
            <PartnerActionButton
              title="Xem tất cả"
              variant="ghost"
              icon={<ArrowRight size={15} color={PARTNER_THEME.primary} />}
              onPress={() => router.push('/partner/bookings')}
            />
          }
        >
          <PartnerLoadState {...bookings} retry={bookings.refresh} />
          {bookings.data && !bookings.error && recentBookings.length === 0 ? (
            <Text style={styles.emptyInline}>Chưa có đơn đặt phòng nào.</Text>
          ) : (
            <View style={styles.listStack}>
              {recentBookings.map((item) => {
                const badge = BOOKING_META[item.status] ?? { label: item.status, tone: 'neutral' as PartnerBadgeTone };
                const created = Number.isNaN(Date.parse(item.createdAt)) ? '' : dateFormat.format(Date.parse(item.createdAt));
                return (
                  <View key={item.id} style={styles.rowItem}>
                    <View style={styles.rowMain}>
                      <View style={styles.rowTop}>
                        <Text style={styles.codeText}>#{item.id}</Text>
                        <PartnerBadge label={badge.label} tone={badge.tone} />
                      </View>
                      <Text style={styles.metaText}>{created}</Text>
                    </View>
                    <View style={styles.rowEnd}>
                      <Text style={styles.priceText}>{formatVnd(item.totalPrice)}</Text>
                      {item.discountAmount > 0 ? (
                        <Text style={styles.discountText}>Giảm {formatVnd(item.discountAmount)}</Text>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </PartnerPanel>

        <PartnerPanel
          style={[styles.splitSide, stacked && styles.stackItem]}
          heading="Chỗ nghỉ của bạn"
          subtitle="Tình trạng hiển thị trên StayFinder"
          headerRight={
            <PartnerActionButton
              title="Quản lý"
              variant="ghost"
              icon={<ArrowRight size={15} color={PARTNER_THEME.primary} />}
              onPress={() => router.push('/partner/properties')}
            />
          }
        >
          <PartnerLoadState {...properties} retry={properties.refresh} />
          {properties.data && !properties.error && propertyList.length === 0 ? (
            <Text style={styles.emptyInline}>Chưa có chỗ nghỉ nào.</Text>
          ) : (
            <View style={styles.listStack}>
              {propertyList.map((prop) => {
                const badge = PROPERTY_META[prop.status] ?? { label: prop.status, tone: 'neutral' as PartnerBadgeTone };
                return (
                  <View key={prop.id} style={styles.propRow}>
                    <View style={styles.propIcon}>
                      <Building2 size={18} color={PARTNER_THEME.primary} />
                    </View>
                    <View style={styles.rowMain}>
                      <View style={styles.rowTop}>
                        <Text style={styles.propName} numberOfLines={1}>{prop.name}</Text>
                      </View>
                      <View style={styles.addressRow}>
                        <MapPin size={12} color={PARTNER_THEME.muted} />
                        <Text style={styles.metaText} numberOfLines={1}>{prop.address}</Text>
                      </View>
                      <View style={styles.propBottom}>
                        <Text style={styles.propPrice}>{formatVnd(prop.basePrice)}/đêm</Text>
                        <PartnerBadge label={badge.label} tone={badge.tone} />
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </PartnerPanel>
      </View>
    </PartnerScreen>
  );
}

const family = TYPOGRAPHY.families;
const styles = StyleSheet.create({
  stack: { flexDirection: 'column' },
  stackItem: { flex: 0, flexBasis: 'auto', width: '100%', minWidth: 0 },
  heroBanner: {
    backgroundColor: PARTNER_THEME.surface,
    borderRadius: 12,
    padding: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 20,
    borderWidth: 1,
    borderColor: PARTNER_THEME.border,
  },
  heroLeft: { flex: 1, minWidth: 0, flexBasis: 220, gap: 8 },
  heroTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: PARTNER_THEME.primarySoft,
    borderWidth: 1,
    borderColor: PARTNER_THEME.primaryBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  heroTagText: { color: PARTNER_THEME.primary, fontFamily: family.semibold, fontSize: 12 },
  heroAmount: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 28, lineHeight: 38, fontVariant: ['tabular-nums'] },
  heroSub: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 14 },
  heroActions: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  splitGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' },
  splitMain: { flex: 1.35, minWidth: 0, flexBasis: 320, maxWidth: '100%' },
  splitSide: { flex: 1, minWidth: 0, flexBasis: 300, maxWidth: '100%' },
  listStack: { gap: 10 },
  rowItem: {
    flexDirection: 'row', flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    backgroundColor: PARTNER_THEME.surfaceMuted,
    borderWidth: 1,
    borderColor: PARTNER_THEME.border,
  },
  rowMain: { flex: 1, flexBasis: 170, minWidth: 0, gap: 4 },
  rowTop: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  codeText: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 14 },
  metaText: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 12, flexShrink: 1 },
  rowEnd: { alignItems: 'flex-end', gap: 2 },
  priceText: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 14, fontVariant: ['tabular-nums'] },
  discountText: { color: '#047857', fontFamily: family.medium, fontSize: 12 },
  propRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    backgroundColor: PARTNER_THEME.surfaceMuted,
    borderWidth: 1,
    borderColor: PARTNER_THEME.border,
  },
  propIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: PARTNER_THEME.primarySoft,
    borderWidth: 1,
    borderColor: PARTNER_THEME.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  propName: { color: PARTNER_THEME.ink, fontFamily: family.semibold, fontSize: 14, flexShrink: 1 },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  propBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  propPrice: { color: PARTNER_THEME.primary, fontFamily: family.bold, fontSize: 14, fontVariant: ['tabular-nums'] },
  emptyInline: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 14, paddingVertical: 8 },
});
