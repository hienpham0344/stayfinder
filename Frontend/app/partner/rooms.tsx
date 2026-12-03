import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  PARTNER_THEME,
  PartnerActionButton,
  PartnerBadge,
  PartnerBadgeTone,
  PartnerChoices,
  PartnerEmptyState,
  PartnerLoadState,
  PartnerNotice,
  PartnerPageControls,
  PartnerPanel,
  PartnerScreen,
  partnerError,
  usePartnerPage,
  usePartnerResource,
} from '../../components/dashboard/PartnerWorkspace';
import { formatVnd, LiveField } from '../../components/live/LiveUi';
import { BedDouble, Building2, Plus, SlidersHorizontal, Users, X } from '../../constants/icons';
import { TYPOGRAPHY } from '../../constants/tokens';
import { ApiError, apiEnabled, ManagementRoom, stayApi } from '../../services/api';
import { useLiveState } from '../../state/LiveState';

const STATUSES = [
  ['AVAILABLE', 'Đang mở bán'],
  ['UNAVAILABLE', 'Tạm đóng'],
  ['MAINTENANCE', 'Bảo trì'],
] as const;

const STATUS_META: Record<ManagementRoom['status'], { label: string; tone: PartnerBadgeTone }> = {
  AVAILABLE: { label: 'Đang mở bán', tone: 'success' },
  UNAVAILABLE: { label: 'Tạm đóng', tone: 'neutral' },
  MAINTENANCE: { label: 'Bảo trì', tone: 'warning' },
};

type RoomForm = {
  id?: string;
  version?: number;
  name: string;
  description: string;
  typeId: string;
  price: string;
  capacity: string;
  status: ManagementRoom['status'];
};

const emptyForm: RoomForm = { name: '', description: '', typeId: '', price: '', capacity: '2', status: 'AVAILABLE' };

export default function PartnerRoomsScreen() {
  const { token } = useLiveState();
  const { accommodationId } = useLocalSearchParams<{ accommodationId?: string }>();
  const [propertyId, setPropertyId] = useState(typeof accommodationId === 'string' ? accommodationId : '');
  const [propertyPage, setPropertyPage] = useState(0);
  const [roomPage, setRoomPage] = useState(0);
  const [form, setForm] = useState<RoomForm | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [confirmDeactivate, setConfirmDeactivate] = useState('');

  const properties = usePartnerPage(token, propertyPage, stayApi.partnerAccommodations);
  const visibleProperties = properties.data?.content ?? [];
  const selectedPropertyId = propertyId || visibleProperties[0]?.id || '';
  const selectedProperty = visibleProperties.find((item) => item.id === selectedPropertyId);

  const loadRooms = useCallback((currentToken: string, currentPage: number) =>
    stayApi.partnerRooms(selectedPropertyId, currentToken, currentPage), [selectedPropertyId]);
  const rooms = usePartnerPage(selectedPropertyId ? token : null, roomPage, loadRooms);
  const catalog = usePartnerResource(form ? token : null, stayApi.partnerCatalogOptions);
  const roomTypes = catalog.data?.roomTypes ?? [];

  const selectProperty = (nextId: string) => {
    if (submitting) return;
    setPropertyId(nextId);
    setRoomPage(0);
    setForm(null);
    setFormError('');
    setNotice('');
    setActionError(''); setConfirmDeactivate('');
  };

  const startEdit = (room: ManagementRoom) => {
    setNotice('');
    setFormError('');
    setForm({
      id: room.id,
      version: room.version,
      name: room.name,
      description: room.description ?? '',
      typeId: room.roomTypeId ?? '',
      price: String(room.price),
      capacity: String(room.capacity),
      status: room.status,
    });
  };

  const update = <T extends keyof RoomForm>(field: T, value: RoomForm[T]) =>
    setForm((current) => current ? { ...current, [field]: value } : null);

  const save = async () => {
    if (!token || !form || submitting || !selectedPropertyId) return;
    const price = Number(form.price);
    const capacity = Number(form.capacity);
    if (!form.name.trim() || !form.typeId || !Number.isSafeInteger(price) || price <= 0 ||
        !Number.isInteger(capacity) || capacity < 1 || capacity > 100) {
      setFormError('Điền tên, loại phòng, giá VND nguyên dương và sức chứa từ 1 đến 100.');
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        roomTypeId: form.typeId,
        price,
        capacity,
        status: form.status,
        version: form.version,
      };
      if (form.id) {
        await stayApi.partnerUpdateRoom(selectedPropertyId, form.id, payload, token);
      } else {
        await stayApi.partnerCreateRoom(selectedPropertyId, payload, token);
        setRoomPage(0);
      }
      setForm(null);
      setNotice('Đã lưu thông tin phòng và cập nhật bảng giá.');
      rooms.refresh();
    } catch (error) {
      setFormError(partnerError(error, 'Không thể lưu phòng.'));
      if (error instanceof ApiError && error.code === 'CONCURRENT_UPDATE') {
        setForm(null);
        setActionError('Phòng đã được cập nhật ở phiên khác. Danh sách đã làm mới; mở Chỉnh sửa để kiểm tra thông tin mới.');
      }
      rooms.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const deactivate = async (room: ManagementRoom) => {
    if (!token || submitting) return;
    setSubmitting(true); setActionError(''); setNotice('');
    try {
      await stayApi.partnerDeactivateRoom(room.accommodationId, room.id, { version: room.version }, token);
      setConfirmDeactivate(''); setForm(null); rooms.refresh();
      setNotice('Đã tạm đóng phòng. Các đơn đã đặt được giữ nguyên.');
    } catch (error) {
      setActionError(partnerError(error, 'Không thể tạm đóng phòng.'));
      if (error instanceof ApiError && error.code === 'CONCURRENT_UPDATE') { setConfirmDeactivate(''); rooms.refresh(); }
    } finally { setSubmitting(false); }
  };

  const roomList = rooms.data?.content ?? [];
  const availableRooms = roomList.filter((r) => r.status === 'AVAILABLE').length;

  return (
    <PartnerScreen
      title="Phòng & Bảng giá"
      description="Chọn chỗ nghỉ để cấu hình hạng phòng, sức chứa, giá theo đêm và trạng thái mở bán."
      action={
        selectedPropertyId ? (
          form ? (
            <PartnerActionButton
              title="Đóng biểu mẫu"
              variant="secondary"
              icon={<X size={15} color={PARTNER_THEME.ink} />}
              disabled={submitting}
              onPress={() => setForm(null)}
            />
          ) : (
            <PartnerActionButton
              title="Thêm phòng mới"
              icon={<Plus size={16} color="#FFFFFF" />}
              onPress={() => { setForm(emptyForm); setNotice(''); setFormError(''); }}
            />
          )
        ) : undefined
      }
    >
      <PartnerLoadState {...properties} retry={properties.refresh} />

      {properties.data?.content.length === 0 ? (
        <PartnerEmptyState
          icon={Building2}
          title="Chưa có chỗ nghỉ nào"
          description="Bạn cần tạo ít nhất một chỗ nghỉ trước khi thiết lập danh sách phòng và bảng giá."
          action={<PartnerActionButton title="Thêm chỗ nghỉ" onPress={() => router.push('/partner/properties')} />}
        />
      ) : null}

      {visibleProperties.length > 0 && (
        <PartnerPanel>
          <PartnerChoices
            label="Đang quản lý chỗ nghỉ"
            options={visibleProperties.map((item) => [item.id, item.name])}
            selected={selectedPropertyId}
            onSelect={selectProperty}
          />
          {selectedProperty && (
            <View style={styles.summaryBar}>
              <Text style={styles.summaryText}>
                Tổng số phòng: <Text style={styles.summaryBold}>{roomList.length}</Text>
              </Text>
              <Text style={styles.summaryDot}>·</Text>
              <Text style={styles.summaryText}>
                Đang mở bán: <Text style={styles.summaryBold}>{availableRooms}</Text>
              </Text>
              <Text style={styles.summaryDot}>·</Text>
              <Text style={styles.summaryText}>
                Giá cơ bản từ: <Text style={styles.summaryBold}>{formatVnd(selectedProperty.basePrice)}/đêm</Text>
              </Text>
            </View>
          )}
          <PartnerPageControls
            page={propertyPage}
            totalPages={properties.data?.totalPages ?? 0}
            onPage={(next) => {
              setPropertyId(selectedPropertyId);
              setPropertyPage(next);
            }}
          />
        </PartnerPanel>
      )}

      {notice ? <PartnerNotice text={notice} tone="success" /> : null}
      {actionError ? <PartnerNotice text={actionError} tone="danger" /> : null}

      {form && (
        <PartnerPanel
          heading={form.id ? 'Chỉnh sửa thông tin phòng' : 'Thêm hạng phòng mới'}
          subtitle="Thiết lập giá bán mỗi đêm, số lượng khách tối đa và trạng thái phòng."
        >
          <PartnerLoadState {...catalog} retry={catalog.refresh} />
          {catalog.data && roomTypes.length === 0 ? (
            <PartnerNotice text="Chưa có loại phòng trong danh mục." tone="warning" />
          ) : null}
          {roomTypes.length > 0 && (
            <PartnerChoices
              label="Loại phòng"
              options={roomTypes.map((type) => [type.id, type.name])}
              selected={form.typeId}
              onSelect={(id) => update('typeId', id)}
            />
          )}
          <View style={styles.formGrid}>
            <View style={styles.formCol}>
              <LiveField label="Tên phòng" value={form.name} onChangeText={(value) => update('name', value)} />
            </View>
            <View style={styles.formCol}>
              <LiveField label="Giá mỗi đêm (VND)" keyboardType="numeric" value={form.price} onChangeText={(value) => update('price', value)} />
            </View>
            <View style={styles.formColSmall}>
              <LiveField label="Sức chứa (khách)" keyboardType="numeric" value={form.capacity} onChangeText={(value) => update('capacity', value)} />
            </View>
          </View>
          <LiveField label="Mô tả tiện nghi phòng" value={form.description} onChangeText={(value) => update('description', value)} />
          <PartnerChoices label="Trạng thái phòng" options={STATUSES} selected={form.status} onSelect={(next) => update('status', next)} />
          {formError ? <PartnerNotice text={formError} tone="danger" /> : null}
          <View style={styles.formActions}>
            <PartnerActionButton
              title={submitting ? 'Đang lưu…' : 'Lưu phòng'}
              disabled={submitting || !form.typeId || !catalog.data}
              onPress={() => void save()}
            />
            <PartnerActionButton title="Hủy" variant="secondary" disabled={submitting} onPress={() => setForm(null)} />
          </View>
        </PartnerPanel>
      )}

      <PartnerLoadState {...rooms} retry={rooms.refresh} />

      {!rooms.loading && rooms.data && roomList.length === 0 ? (
        <PartnerEmptyState
          icon={BedDouble}
          title="Chỗ nghỉ này chưa có phòng"
          description="Thêm hạng phòng đầu tiên để khách hàng có thể đặt phòng trên ứng dụng."
          action={!form ? (
            <PartnerActionButton
              title="Thêm phòng ngay"
              icon={<Plus size={15} color="#FFFFFF" />}
              onPress={() => { setForm(emptyForm); setNotice(''); setFormError(''); }}
            />
          ) : undefined}
        />
      ) : (
        <View style={styles.grid}>
          {roomList.map((room) => {
            const badge = STATUS_META[room.status] ?? { label: room.status, tone: 'neutral' as PartnerBadgeTone };
            return (
              <PartnerPanel key={room.id} style={styles.roomCard}>
                <View style={styles.cardTop}>
                  <View style={styles.iconWrap}>
                    <BedDouble size={19} color={PARTNER_THEME.primary} />
                  </View>
                  <PartnerBadge label={badge.label} tone={badge.tone} />
                </View>

                <View style={styles.cardBody}>
                  <Text style={styles.roomName}>{room.name}</Text>
                  {room.description ? (
                    <Text style={styles.roomDesc} numberOfLines={2}>{room.description}</Text>
                  ) : null}
                  <View style={styles.metaRow}>
                    <View style={styles.metaChip}>
                      <Users size={13} color={PARTNER_THEME.subtle} />
                      <Text style={styles.metaChipText}>Tối đa {room.capacity} khách</Text>
                    </View>
                  </View>
                </View>

                <View style={styles.cardFooter}>
                  <View>
                    <Text style={styles.priceLabel}>Giá bán mỗi đêm</Text>
                    <Text style={styles.priceValue}>
                      {formatVnd(room.price)}
                      <Text style={styles.priceUnit}> / đêm</Text>
                    </Text>
                  </View>
                  <PartnerActionButton
                    title="Chỉnh sửa"
                    variant="secondary"
                    icon={<SlidersHorizontal size={14} color={PARTNER_THEME.ink} />}
                    disabled={submitting}
                    onPress={() => startEdit(room)}
                  />
                </View>
                {apiEnabled && room.status !== 'UNAVAILABLE' && <PartnerActionButton title="Tạm đóng phòng" variant="secondary"
                  disabled={submitting} onPress={() => setConfirmDeactivate(room.id)} />}
                {confirmDeactivate === room.id && <View style={styles.formActions}>
                  <Text style={styles.roomDesc}>Ngừng nhận đơn mới cho phòng này?</Text>
                  <PartnerActionButton title="Xác nhận tạm đóng" disabled={submitting} onPress={() => void deactivate(room)} />
                  <PartnerActionButton title="Hủy" variant="secondary" disabled={submitting} onPress={() => setConfirmDeactivate('')} />
                </View>}
              </PartnerPanel>
            );
          })}
        </View>
      )}

      <PartnerPageControls page={roomPage} totalPages={rooms.data?.totalPages ?? 0} onPage={setRoomPage} />
    </PartnerScreen>
  );
}

const family = TYPOGRAPHY.families;
const styles = StyleSheet.create({
  summaryBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: PARTNER_THEME.border,
  },
  summaryText: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 13 },
  summaryBold: { color: PARTNER_THEME.ink, fontFamily: family.bold },
  summaryDot: { color: PARTNER_THEME.borderStrong },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  formCol: { flex: 1.3, minWidth: 220 },
  formColSmall: { flex: 0.7, minWidth: 150 },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  roomCard: { flexGrow: 1, flexBasis: 320, justifyContent: 'space-between' },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: PARTNER_THEME.primarySoft,
    borderWidth: 1,
    borderColor: PARTNER_THEME.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { gap: 8 },
  roomName: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 16, lineHeight: 22 },
  roomDesc: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 13, lineHeight: 19 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: PARTNER_THEME.surfaceMuted,
    borderWidth: 1,
    borderColor: PARTNER_THEME.border,
  },
  metaChipText: { color: PARTNER_THEME.subtle, fontFamily: family.medium, fontSize: 12 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: PARTNER_THEME.border,
  },
  priceLabel: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 11 },
  priceValue: { color: PARTNER_THEME.primary, fontFamily: family.bold, fontSize: 18, fontVariant: ['tabular-nums'] },
  priceUnit: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 12 },
});
