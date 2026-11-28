import React, { useCallback, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import {
  PartnerChoices, PartnerLoadState, PartnerPageControls, PartnerPanel, PartnerScreen,
  partnerError, usePartnerPage, usePartnerResource,
} from '../../components/dashboard/PartnerWorkspace';
import { formatVnd, LiveButton, LiveField, LiveMessage } from '../../components/live/LiveUi';
import { stayApi, type ManagementRoom } from '../../services/api';
import { useLiveState } from '../../state/LiveState';

const STATUSES = [['AVAILABLE', 'Có thể đặt'], ['MAINTENANCE', 'Bảo trì'], ['UNAVAILABLE', 'Dừng nhận đặt']] as const;
const statusLabels = new Map<string, string>(STATUSES);
type RoomForm = {
  id?: string; version?: number; name: string; description: string; typeId: string; price: string;
  capacity: string; status: ManagementRoom['status'];
};
const emptyForm: RoomForm = { name: '', description: '', typeId: '', price: '', capacity: '2', status: 'AVAILABLE' };

export default function PartnerRoomsScreen() {
  const { accommodationId } = useLocalSearchParams<{ accommodationId?: string }>();
  return <PartnerRoomInventory key={accommodationId ?? ''} initialProperty={accommodationId ?? ''} />;
}

function PartnerRoomInventory({ initialProperty }: { initialProperty: string }) {
  const { token } = useLiveState();
  const [propertyPage, setPropertyPage] = useState(0);
  const [propertyId, setPropertyId] = useState(initialProperty);
  const [roomPage, setRoomPage] = useState(0);
  const [form, setForm] = useState<RoomForm | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const properties = usePartnerPage(token, propertyPage, stayApi.partnerAccommodations);
  const visibleProperties = properties.data?.content ?? [];
  const selectedPropertyId = propertyId || visibleProperties[0]?.id || '';
  const loadRooms = useCallback((currentToken: string, currentPage: number) =>
    stayApi.partnerRooms(selectedPropertyId, currentToken, currentPage), [selectedPropertyId]);
  const rooms = usePartnerPage(selectedPropertyId ? token : null, roomPage, loadRooms);
  const catalog = usePartnerResource(form ? token : null, stayApi.partnerCatalogOptions);
  const roomTypes = catalog.data?.roomTypes ?? [];

  const selectProperty = (id: string) => {
    if (submitting || id === selectedPropertyId) return;
    setPropertyId(id);
    setRoomPage(0);
    setForm(null);
    setFormError('');
    setNotice('');
  };

  const startEdit = (room: ManagementRoom) => {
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
    setNotice('');
    setFormError('');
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
      setNotice('Đã lưu phòng. Chỗ nghỉ sẽ được kiểm duyệt lại.');
      rooms.refresh();
    } catch (error) {
      setFormError(partnerError(error, 'Không thể lưu phòng.'));
      rooms.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  return <PartnerScreen title="Phòng và bảng giá" description="Quản lý giá, sức chứa và trạng thái từng phòng.">
    <PartnerLoadState {...properties} retry={properties.refresh} />
    {properties.data?.content.length === 0 && <PartnerPanel heading="Chưa có chỗ nghỉ">
      <LiveButton title="Thêm chỗ nghỉ" onPress={() => router.push('/partner/properties')} />
    </PartnerPanel>}
    {visibleProperties.length > 0 && <PartnerChoices label="Chỗ nghỉ" options={visibleProperties.map((item) => [item.id, item.name])}
      selected={selectedPropertyId} onSelect={selectProperty} />}
    <PartnerPageControls page={propertyPage} totalPages={properties.data?.totalPages ?? 0} onPage={(next) => {
      setPropertyId(selectedPropertyId);
      setPropertyPage(next);
    }} />

    {notice && <LiveMessage text={notice} />}
    {form && <PartnerPanel heading={form.id ? 'Cập nhật phòng' : 'Thêm phòng'}>
      <PartnerLoadState {...catalog} retry={catalog.refresh} />
      {catalog.data && roomTypes.length === 0 && <LiveMessage text="Chưa có loại phòng trong danh mục." />}
      {roomTypes.length > 0 && <PartnerChoices label="Loại phòng" options={roomTypes.map((type) => [type.id, type.name])}
        selected={form.typeId} onSelect={(id) => update('typeId', id)} />}
      <LiveField label="Tên phòng" value={form.name} onChangeText={(value) => update('name', value)} />
      <LiveField label="Giá mỗi đêm (VND)" keyboardType="numeric" value={form.price} onChangeText={(value) => update('price', value)} />
      <LiveField label="Sức chứa (khách)" keyboardType="numeric" value={form.capacity} onChangeText={(value) => update('capacity', value)} />
      <LiveField label="Mô tả" value={form.description} onChangeText={(value) => update('description', value)} />
      <PartnerChoices label="Trạng thái phòng" options={STATUSES} selected={form.status} onSelect={(status) => update('status', status)} />
      {formError && <LiveMessage text={formError} />}
      <LiveButton title={submitting ? 'Đang lưu…' : 'Lưu phòng'} disabled={submitting || !form.typeId || !catalog.data} onPress={() => void save()} />
      <LiveButton title="Đóng" secondary disabled={submitting} onPress={() => setForm(null)} />
    </PartnerPanel>}

    <PartnerLoadState {...rooms} retry={rooms.refresh} />
    {!form && rooms.data && <LiveButton title="Thêm phòng" onPress={() => { setForm(emptyForm); setNotice(''); setFormError(''); }} />}
    {rooms.data?.content.length === 0 && <LiveMessage text="Chỗ nghỉ này chưa có phòng." />}
    {rooms.data?.content.map((room) =>
      <PartnerPanel key={room.id} heading={room.name}
        subtitle={formatVnd(room.price) + '/đêm · ' + room.capacity + ' khách · ' + (statusLabels.get(room.status) ?? room.status)}>
        <LiveButton title="Cập nhật phòng" secondary disabled={submitting} onPress={() => startEdit(room)} />
      </PartnerPanel>)}
    <PartnerPageControls page={roomPage} totalPages={rooms.data?.totalPages ?? 0} onPage={setRoomPage} />
  </PartnerScreen>;
}
