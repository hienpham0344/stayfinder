import React, { useCallback, useState } from 'react';
import { router } from 'expo-router';
import {
  PartnerChoices, PartnerLoadState, PartnerPageControls, PartnerPanel, PartnerScreen,
  partnerError, usePartnerPage, usePartnerResource,
} from '../../components/dashboard/PartnerWorkspace';
import { formatVnd, LiveButton, LiveField, LiveMessage } from '../../components/live/LiveUi';
import { stayApi } from '../../services/api';
import { useLiveState } from '../../state/LiveState';

const FILTERS = [['ALL', 'Tất cả'], ['PENDING', 'Chờ duyệt'], ['ACTIVE', 'Đang hoạt động'], ['INACTIVE', 'Ngừng hoạt động']] as const;
type PropertyFilter = typeof FILTERS[number][0];
const statusLabels = new Map<string, string>(FILTERS);
const emptyForm = { name: '', address: '', description: '', price: '', typeId: '', image: '' };

export default function PartnerPropertiesScreen() {
  const { token } = useLiveState();
  const [status, setStatus] = useState<PropertyFilter>('ALL');
  const [page, setPage] = useState(0);
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback((currentToken: string, currentPage: number) =>
    stayApi.partnerAccommodations(currentToken, currentPage, status === 'ALL' ? undefined : status), [status]);
  const properties = usePartnerPage(token, page, load);
  const catalog = usePartnerResource(showForm ? token : null, stayApi.partnerCatalogOptions);
  const accommodationTypes = catalog.data?.accommodationTypes ?? [];

  const update = (field: keyof typeof form, value: string) => setForm((current) => ({ ...current, [field]: value }));

  const create = async () => {
    if (!token || submitting) return;
    const basePrice = Number(form.price);
    if (!form.name.trim() || !form.address.trim() || !form.typeId || !Number.isSafeInteger(basePrice) || basePrice <= 0) {
      setFormError('Điền tên, địa chỉ, loại chỗ nghỉ và giá VND nguyên lớn hơn 0.');
      return;
    }
    setFormError('');
    setNotice('');
    setSubmitting(true);
    try {
      await stayApi.partnerCreateAccommodation({
        name: form.name.trim(),
        address: form.address.trim(),
        description: form.description.trim() || null,
        typeId: form.typeId,
        basePrice,
        imageUrls: form.image.trim() ? [form.image.trim()] : [],
        featureIds: [],
      }, token);
      setStatus('PENDING');
      setPage(0);
      properties.refresh();
      setNotice('Đã gửi chỗ nghỉ để kiểm duyệt.');
      setShowForm(false);
      setForm(emptyForm);
    } catch (error) {
      setFormError(partnerError(error, 'Không thể tạo chỗ nghỉ.'));
    } finally {
      setSubmitting(false);
    }
  };

  return <PartnerScreen title="Chỗ nghỉ của tôi" description="Theo dõi xét duyệt và quản lý phòng của từng chỗ nghỉ.">
    {notice && <LiveMessage text={notice} />}
    {showForm ? <PartnerPanel heading="Thêm chỗ nghỉ">
      <PartnerLoadState {...catalog} retry={catalog.refresh} />
      {catalog.data && accommodationTypes.length === 0 && <LiveMessage text="Chưa có loại chỗ nghỉ trong danh mục." />}
      {accommodationTypes.length > 0 && <PartnerChoices label="Loại chỗ nghỉ"
        options={accommodationTypes.map((type) => [type.id, type.name])} selected={form.typeId} onSelect={(id) => update('typeId', id)} />}
      <LiveField label="Tên chỗ nghỉ" value={form.name} onChangeText={(value) => update('name', value)} />
      <LiveField label="Địa chỉ" value={form.address} onChangeText={(value) => update('address', value)} />
      <LiveField label="Giá từ mỗi đêm (VND)" keyboardType="numeric" value={form.price} onChangeText={(value) => update('price', value)} />
      <LiveField label="Mô tả" value={form.description} onChangeText={(value) => update('description', value)} />
      <LiveField label="URL ảnh (không bắt buộc)" value={form.image} onChangeText={(value) => update('image', value)} />
      {formError && <LiveMessage text={formError} />}
      <LiveButton title={submitting ? 'Đang gửi…' : 'Gửi kiểm duyệt'} onPress={() => void create()}
        disabled={submitting || !form.typeId || !catalog.data} />
      <LiveButton title="Đóng" onPress={() => { setShowForm(false); setFormError(''); }} disabled={submitting} secondary />
    </PartnerPanel> : <LiveButton title="Thêm chỗ nghỉ" onPress={() => { setNotice(''); setShowForm(true); }} />}

    <PartnerChoices label="Trạng thái" options={FILTERS} selected={status} onSelect={(next) => { setStatus(next); setPage(0); }} />
    <PartnerLoadState {...properties} retry={properties.refresh} />
    {properties.data?.content.length === 0 && <LiveMessage text="Chưa có chỗ nghỉ ở trạng thái này." />}
    {properties.data?.content.map((property) =>
      <PartnerPanel key={property.id} heading={property.name}
        subtitle={property.address + ' · ' + (statusLabels.get(property.status) ?? property.status) + ' · ' + formatVnd(property.basePrice) + '/đêm'}>
        <LiveButton title="Quản lý phòng" secondary
          onPress={() => router.push({ pathname: '/partner/rooms', params: { accommodationId: property.id } })} />
      </PartnerPanel>)}
    <PartnerPageControls page={page} totalPages={properties.data?.totalPages ?? 0} onPage={setPage} />
  </PartnerScreen>;
}
