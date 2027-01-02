import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  PARTNER_THEME, PartnerActionButton, PartnerBadge, PartnerBadgeTone, PartnerChoices,
  PartnerLoadState, PartnerNotice, PartnerPanel, PartnerScreen,
} from '../../components/dashboard/PartnerWorkspace';
import { useRoomCalendar } from '../../components/partner/useRoomCalendar';
import { formatVnd } from '../../components/live/LiveUi';
import { AppText } from '../../components/ui/AppText';
import { AppTextInput } from '../../components/ui/AppTextInput';
import { useScreenLayout } from '../../components/ui/useScreenLayout';
import { RADII, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import { apiEnabled, RoomAvailability, RoomCalendarDay } from '../../services/api';
import { useLiveState } from '../../state/LiveState';

const statuses: Record<RoomCalendarDay['state'], { label: string; tone: PartnerBadgeTone }> = {
  OPEN: { label: 'Mở bán', tone: 'success' },
  BLOCKED: { label: 'Tạm khóa', tone: 'warning' },
  EXTERNAL: { label: 'Đặt qua kênh khác', tone: 'neutral' },
  RESERVED: { label: 'Đã đặt trên StayFinder', tone: 'info' },
};
const options = (['OPEN', 'BLOCKED', 'EXTERNAL'] as const).map(key => [key, statuses[key].label] as const);

export default function PartnerRoomCalendarScreen() {
  const { token } = useLiveState();
  const { roomId, roomName, accommodationId } = useLocalSearchParams<{
    roomId?: string; roomName?: string; accommodationId?: string;
  }>();
  return (
    <PartnerScreen
      title="Lịch phòng"
      description={typeof roomName === 'string' ? roomName : undefined}
      action={<PartnerActionButton title="Danh sách phòng" variant="secondary" onPress={() =>
        router.dismissTo({ pathname: '/partner/rooms', params: { accommodationId } })
      } />}
    >
      {!apiEnabled ? <PartnerNotice text="Cần kết nối máy chủ để quản lý lịch phòng." tone="warning" />
        : typeof roomId === 'string' && roomId.trim() && token
          ? <CalendarEditor key={roomId} roomId={roomId} token={token} />
          : <PartnerNotice text="Chọn phòng từ danh sách để xem lịch." tone="warning" />}
    </PartnerScreen>
  );
}

function CalendarEditor({ roomId, token }: { roomId: string; token: string }) {
  const { width, fontScale } = useScreenLayout();
  const stacked = width < 768 || fontScale >= 1.3;
  const calendar = useRoomCalendar(roomId, token);
  const { draft, saving, days, ready, complete, reserved } = calendar;
  return (
    <>
      <PartnerPanel heading="Khoảng ngày" subtitle="Chọn 1–62 đêm từ hôm nay theo giờ Việt Nam. Không tính ngày kết thúc.">
        <View style={[styles.row, stacked && styles.stack]}>
          {(['from', 'until'] as const).map(field => {
            const label = field === 'from' ? 'Ngày bắt đầu' : 'Ngày kết thúc';
            return (
              <View key={field} style={[styles.field, !stacked && styles.column]}>
                <AppText style={styles.label}>{label}</AppText>
                <AppTextInput
                  accessibilityLabel={label}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={PARTNER_THEME.muted}
                  style={styles.input}
                  autoCorrect={false}
                  editable={!saving}
                  value={draft[field]}
                  onChangeText={value => calendar.edit({ ...draft, [field]: value })}
                  onSubmitEditing={calendar.reload}
                />
              </View>
            );
          })}
        </View>
        <PartnerActionButton title="Xem lịch" variant="secondary" onPress={calendar.reload} disabled={saving || calendar.loading} />
        {calendar.error ? <PartnerNotice tone="danger" text={calendar.error} /> : null}
        <PartnerLoadState loading={calendar.loading} error={calendar.loadError} retry={calendar.reload} />
        {ready && !complete && (
          <PartnerNotice tone="warning" text="Dữ liệu lịch không đầy đủ hoặc không hợp lệ. Hãy tải lại lịch." />
        )}
        {complete && reserved && (
          <PartnerNotice tone="warning" text="Để đổi trạng thái, hãy chọn khoảng ngày không có đêm đã đặt trên StayFinder. Bạn vẫn có thể chỉnh giá mà không ảnh hưởng đến đơn đã đặt." />
        )}
        {complete && !reserved && (
          <>
            <PartnerChoices<RoomAvailability | ''>
              label={`Áp dụng cho cả ${days.length} đêm`}
              options={options}
              selected={calendar.state}
              onSelect={calendar.setState}
              disabled={saving}
            />
            <PartnerActionButton title={calendar.operation === 'availability' ? 'Đang lưu…' : 'Lưu trạng thái'} disabled={!calendar.canSave} onPress={calendar.save} />
            {calendar.saved === 'availability' && !calendar.state && <PartnerNotice tone="success" text="Đã cập nhật lịch phòng." />}
          </>
        )}
      </PartnerPanel>
      {complete && <PriceEditor calendar={calendar} />}
      {ready && days.length > 0 && (
        <PartnerPanel heading="Giá và trạng thái từng đêm">
          <View style={[styles.row, stacked && styles.stack]}>
            {days.map(day => (
              <View key={day.date} style={[styles.day, !stacked && styles.tile]}>
                <AppText style={styles.label}>{['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][new Date(day.date).getUTCDay()]} · {day.date}</AppText>
                <PartnerBadge {...statuses[day.state]} />
                <AppText style={styles.rate}>
                  {formatVnd(day.price)} · {day.customPrice == null ? 'Giá cơ bản' : 'Giá tùy chỉnh'}
                </AppText>
              </View>
            ))}
          </View>
        </PartnerPanel>
      )}
    </>
  );
}

function PriceEditor({ calendar }: { calendar: ReturnType<typeof useRoomCalendar> }) {
  const { priceDraft, pricing, editPrice, saving, days } = calendar;
  const reset = priceDraft.mode === 'reset';
  return (
    <PartnerPanel heading="Giá theo đêm" subtitle={`Giá cơ bản của phòng: ${formatVnd(days[0].basePrice)}/đêm`}>
      <PartnerChoices<'all' | 'weekends'>
        label="Áp dụng cho"
        options={[['all', 'Tất cả các đêm'], ['weekends', 'Chỉ thứ Bảy và Chủ nhật']]}
        selected={priceDraft.weekendsOnly ? 'weekends' : 'all'}
        onSelect={scope => editPrice({ ...priceDraft, weekendsOnly: scope === 'weekends' })}
        disabled={saving}
      />
      <PartnerChoices<'custom' | 'reset'>
        label="Mức giá"
        options={[['custom', 'Đặt giá mới'], ['reset', 'Dùng giá cơ bản']]}
        selected={priceDraft.mode}
        onSelect={mode => editPrice({ ...priceDraft, mode })}
        disabled={saving}
      />
      {!reset && (
        <View style={styles.field}>
          <AppText style={styles.label}>Giá mỗi đêm (VND)</AppText>
          <AppTextInput
            accessibilityLabel="Giá mỗi đêm (VND)"
            keyboardType="number-pad"
            placeholder="Ví dụ: 850000"
            placeholderTextColor={PARTNER_THEME.muted}
            style={styles.input}
            editable={!saving}
            value={priceDraft.amount}
            onChangeText={amount => editPrice({ ...priceDraft, amount })}
          />
        </View>
      )}
      {!pricing.count ? <PartnerNotice tone="warning" text="Khoảng ngày này không có đêm cuối tuần." />
        : pricing.price === undefined ? <PartnerNotice tone={priceDraft.amount ? 'warning' : 'info'} text="Nhập số nguyên từ 1 đến 1.000.000.000 VND, không dùng dấu phân cách." />
        : !pricing.changed ? <PartnerNotice text="Các đêm đã chọn đang dùng mức giá này." />
        : <AppText style={styles.label}>{formatVnd(pricing.price ?? days[0].basePrice)}/đêm · {pricing.count} đêm</AppText>}
      <PartnerActionButton
        title={calendar.operation === 'prices' ? 'Đang lưu…' : reset ? 'Khôi phục giá cơ bản' : 'Lưu giá'}
        disabled={!calendar.canSavePrices}
        onPress={calendar.savePrices}
      />
      {calendar.priceError ? <PartnerNotice tone="danger" text={calendar.priceError} />
        : calendar.saved === 'prices' && <PartnerNotice tone="success" text="Đã cập nhật giá phòng." />}
    </PartnerPanel>
  );
}

const styles = StyleSheet.create({
  rate: { width: '100%', color: PARTNER_THEME.ink, fontSize: TYPOGRAPHY.sizes.base },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  stack: { flexDirection: 'column', flexWrap: 'nowrap' },
  field: { gap: SPACING.sm },
  column: { flex: 1 },
  label: { color: PARTNER_THEME.ink, fontFamily: TYPOGRAPHY.families.medium, fontSize: TYPOGRAPHY.sizes.base },
  input: {
    backgroundColor: PARTNER_THEME.surface, color: PARTNER_THEME.ink, paddingHorizontal: SPACING.md,
    borderRadius: RADII.sm, borderWidth: 1, borderColor: PARTNER_THEME.borderStrong,
  },
  day: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: SPACING.sm,
    padding: SPACING.md, backgroundColor: PARTNER_THEME.surfaceMuted, borderRadius: RADII.sm,
  },
  tile: { flexGrow: 1, flexBasis: 320 },
});
