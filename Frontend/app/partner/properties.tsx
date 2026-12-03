import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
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
import { ArrowRight, BedDouble, Building2, MapPin, Plus, X } from '../../constants/icons';
import { TYPOGRAPHY } from '../../constants/tokens';
import { stayApi } from '../../services/api';
import { useLiveState } from '../../state/LiveState';

const FILTERS = [
  ['ALL', 'Tất cả'],
  ['ACTIVE', 'Đang hoạt động'],
  ['PENDING', 'Chờ duyệt'],
  ['INACTIVE', 'Ngừng hoạt động'],
] as const;
type PropertyFilter = typeof FILTERS[number][0];

const STATUS_META: Record<string, { label: string; tone: PartnerBadgeTone }> = {
  ACTIVE: { label: 'Đang hoạt động', tone: 'success' },
  PENDING: { label: 'Chờ duyệt', tone: 'warning' },
  INACTIVE: { label: 'Ngừng hoạt động', tone: 'neutral' },
};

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

  const loadProperties = useCallback((currentToken: string, currentPage: number) =>
    stayApi.partnerAccommodations(currentToken, currentPage, status === 'ALL' ? undefined : status), [status]);
  const properties = usePartnerPage(token, page, loadProperties);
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
      setNotice('Đã gửi chỗ nghỉ để quản trị viên kiểm duyệt.');
      setShowForm(false);
      setForm(emptyForm);
    } catch (error) {
      setFormError(partnerError(error, 'Không thể tạo chỗ nghỉ.'));
    } finally {
      setSubmitting(false);
    }
  };

  const items = properties.data?.content ?? [];

  return (
    <PartnerScreen
      title="Chỗ nghỉ của tôi"
      description="Quản lý danh sách cơ sở lưu trú, theo dõi trạng thái kiểm duyệt và truy cập nhanh bảng giá phòng."
      action={
        showForm ? (
          <PartnerActionButton
            title="Đóng biểu mẫu"
            variant="secondary"
            icon={<X size={15} color={PARTNER_THEME.ink} />}
            onPress={() => { setShowForm(false); setFormError(''); }}
          />
        ) : (
          <PartnerActionButton
            title="Thêm chỗ nghỉ mới"
            icon={<Plus size={16} color="#FFFFFF" />}
            onPress={() => { setNotice(''); setShowForm(true); }}
          />
        )
      }
    >
      {notice ? <PartnerNotice text={notice} tone="success" /> : null}

      {showForm && (
        <PartnerPanel heading="Đăng ký chỗ nghỉ mới" subtitle="Điền thông tin cơ bản để gửi yêu cầu xét duyệt hiển thị trên StayFinder.">
          <PartnerLoadState {...catalog} retry={catalog.refresh} />
          {catalog.data && accommodationTypes.length === 0 ? (
            <PartnerNotice text="Chưa có loại chỗ nghỉ trong danh mục." tone="warning" />
          ) : null}
          {accommodationTypes.length > 0 && (
            <PartnerChoices
              label="Loại chỗ nghỉ"
              options={accommodationTypes.map((type) => [type.id, type.name])}
              selected={form.typeId}
              onSelect={(id) => update('typeId', id)}
            />
          )}
          <View style={styles.formGrid}>
            <View style={styles.formCol}>
              <LiveField label="Tên chỗ nghỉ" value={form.name} onChangeText={(value) => update('name', value)} />
            </View>
            <View style={styles.formCol}>
              <LiveField label="Giá từ mỗi đêm (VND)" keyboardType="numeric" value={form.price} onChangeText={(value) => update('price', value)} />
            </View>
          </View>
          <LiveField label="Địa chỉ chi tiết" value={form.address} onChangeText={(value) => update('address', value)} />
          <LiveField label="Mô tả nổi bật" value={form.description} onChangeText={(value) => update('description', value)} />
          <LiveField label="URL ảnh bìa (không bắt buộc)" value={form.image} onChangeText={(value) => update('image', value)} />
          {formError ? <PartnerNotice text={formError} tone="danger" /> : null}
          <View style={styles.formActions}>
            <PartnerActionButton
              title={submitting ? 'Đang gửi…' : 'Gửi kiểm duyệt'}
              onPress={() => void create()}
              disabled={submitting || !form.typeId || !catalog.data}
            />
            <PartnerActionButton
              title="Hủy"
              variant="secondary"
              disabled={submitting}
              onPress={() => { setShowForm(false); setFormError(''); }}
            />
          </View>
        </PartnerPanel>
      )}

      <View style={styles.toolbar}>
        <PartnerChoices
          options={FILTERS}
          selected={status}
          onSelect={(next) => { setStatus(next); setPage(0); }}
        />
        {properties.data ? (
          <Text style={styles.countText}>{items.length} chỗ nghỉ</Text>
        ) : null}
      </View>

      <PartnerLoadState {...properties} retry={properties.refresh} />

      {!properties.loading && properties.data && items.length === 0 ? (
        <PartnerEmptyState
          icon={Building2}
          title="Chưa có chỗ nghỉ ở trạng thái này"
          description="Thử chuyển bộ lọc trạng thái hoặc thêm mới một chỗ nghỉ để bắt đầu mở bán phòng."
          action={!showForm ? (
            <PartnerActionButton
              title="Thêm chỗ nghỉ"
              icon={<Plus size={15} color="#FFFFFF" />}
              onPress={() => { setNotice(''); setShowForm(true); }}
            />
          ) : undefined}
        />
      ) : (
        <View style={styles.grid}>
          {items.map((property) => {
            const badge = STATUS_META[property.status] ?? { label: property.status, tone: 'neutral' as PartnerBadgeTone };
            return (
              <PartnerPanel key={property.id} style={styles.propertyCard}>
                <View style={styles.cardTop}>
                  <View style={styles.iconWrap}>
                    <Building2 size={20} color={PARTNER_THEME.primary} />
                  </View>
                  <PartnerBadge label={badge.label} tone={badge.tone} />
                </View>

                <View style={styles.cardBody}>
                  <Text style={styles.propertyName}>{property.name}</Text>
                  <View style={styles.addressRow}>
                    <MapPin size={14} color={PARTNER_THEME.muted} />
                    <Text style={styles.addressText}>{property.address}</Text>
                  </View>
                  {property.description ? (
                    <Text style={styles.descText} numberOfLines={2}>{property.description}</Text>
                  ) : null}
                </View>

                <View style={styles.cardFooter}>
                  <View>
                    <Text style={styles.priceLabel}>Giá tham khảo từ</Text>
                    <Text style={styles.priceValue}>
                      {formatVnd(property.basePrice)}
                      <Text style={styles.priceUnit}> / đêm</Text>
                    </Text>
                  </View>
                  <PartnerActionButton
                    title="Quản lý phòng"
                    variant="soft"
                    icon={<BedDouble size={15} color={PARTNER_THEME.primary} />}
                    onPress={() => router.push({ pathname: '/partner/rooms', params: { accommodationId: property.id } })}
                  />
                </View>
              </PartnerPanel>
            );
          })}
        </View>
      )}

      <PartnerPageControls page={page} totalPages={properties.data?.totalPages ?? 0} onPage={setPage} />
    </PartnerScreen>
  );
}

const family = TYPOGRAPHY.families;
const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  countText: { color: PARTNER_THEME.muted, fontFamily: family.medium, fontSize: 13 },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  formCol: { flex: 1, minWidth: 240 },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  propertyCard: { flexGrow: 1, flexBasis: 340, justifyContent: 'space-between' },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: PARTNER_THEME.primarySoft,
    borderWidth: 1,
    borderColor: PARTNER_THEME.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { gap: 8 },
  propertyName: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 17, lineHeight: 24 },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  addressText: { color: PARTNER_THEME.subtle, fontFamily: family.regular, fontSize: 13, flex: 1 },
  descText: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 13, lineHeight: 20 },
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
