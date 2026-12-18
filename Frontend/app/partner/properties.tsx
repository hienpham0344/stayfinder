import { useScreenLayout } from '../../components/ui/useScreenLayout';
import { AppText as Text } from '../../components/ui/AppText';
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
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
import { ApiError, apiEnabled, stayApi } from '../../services/api';
import { LoadingSkeleton } from '../../components/ui/AsyncFeedback';
import { useAppNotice } from '../../components/ui/AppNotice';
import { useLiveState } from '../../state/LiveState';
import { isValidPropertyImageUrl, parseOptionalCoordinate, propertyWrite, type PropertyEditDetail, type PropertyForm } from '../../components/partner/partnerForms';
import { capPaginationPages } from '../../utils/frontendState';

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

const emptyForm: Required<PropertyForm> = {
  name: '', address: '', description: '', price: '', typeId: '', image: '',
  latitude: '', longitude: '', featureIds: [],
};

export default function PartnerPropertiesScreen() {
  const { width, fontScale } = useScreenLayout();
  const stacked = width < 768 || fontScale >= 1.3;
  const { token } = useLiveState();
  const [status, setStatus] = useState<PropertyFilter>('ALL');
  const [page, setPage] = useState(0);
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const notify = useAppNotice();
  const [loadingEdit, setLoadingEdit] = useState(false);
  const [editing, setEditing] = useState<PropertyEditDetail | null>(null);
  const [actionError, setActionError] = useState('');
  const [confirmDeactivate, setConfirmDeactivate] = useState('');

  const loadProperties = useCallback((currentToken: string, currentPage: number) =>
    stayApi.partnerAccommodations(currentToken, currentPage, status === 'ALL' ? undefined : status), [status]);
  const properties = usePartnerPage(token, page, loadProperties, setPage);
  const catalog = usePartnerResource(showForm ? token : null, stayApi.partnerCatalogOptions);
  const loadMeta = useCallback(() => stayApi.catalogMetadata(), []);
  const metadata = usePartnerResource(showForm ? (token ?? 'demo') : null, loadMeta);
  const staleProperties = properties.refreshing || !!properties.error;
  const accommodationTypes = catalog.data?.accommodationTypes ?? [];
  const availableFeatures = metadata.data?.features ?? [];

  const update = (field: Exclude<keyof Required<PropertyForm>, 'featureIds'>, value: string) => {
    if (!submitting) setForm((current) => ({ ...current, [field]: value }));
  };
  const toggleFeature = (featureId: string) => {
    if (submitting) return;
    setForm((current) => ({
      ...current,
      featureIds: current.featureIds.includes(featureId)
        ? current.featureIds.filter((id) => id !== featureId)
        : [...current.featureIds, featureId],
    }));
  };

  const edit = async (id: string) => {
    if (!token || submitting || staleProperties) return;
    setLoadingEdit(true); setShowForm(false);
    setSubmitting(true); setActionError(''); setFormError('');
    try {
      const found = await stayApi.partnerAccommodation(id, token);
      setEditing(found);
      setForm({
        name: found.accommodation.name, address: found.accommodation.address,
        description: found.accommodation.description ?? '', price: String(found.accommodation.basePrice),
        typeId: found.accommodation.typeId ?? '', image: found.imageUrls[0] ?? '',
        latitude: found.accommodation.latitude != null ? String(found.accommodation.latitude) : '',
        longitude: found.accommodation.longitude != null ? String(found.accommodation.longitude) : '',
        featureIds: [...found.featureIds],
      });
      setShowForm(true);
    } catch (error) { setActionError(partnerError(error, 'Không thể tải thông tin chỗ nghỉ.')); }
    finally { setSubmitting(false); setLoadingEdit(false); }
  };

  const deactivate = async (id: string, version: number) => {
    if (!token || submitting || staleProperties) return;
    setSubmitting(true); setActionError('');
    try {
      await stayApi.partnerDeactivateAccommodation(id, { version }, token);
      setConfirmDeactivate(''); notify('Đã ngừng hoạt động chỗ nghỉ. Các đơn đã đặt được giữ nguyên.');
      if (editing?.accommodation.id === id) { setShowForm(false); setEditing(null); }
      properties.refresh();
    } catch (error) {
      setActionError(partnerError(error, 'Không thể ngừng hoạt động chỗ nghỉ.'));
      if (error instanceof ApiError && error.code === 'CONCURRENT_UPDATE') { setConfirmDeactivate(''); properties.refresh(); }
    } finally { setSubmitting(false); }
  };

  const create = async () => {
    if (!token || submitting || (editing && staleProperties)) return;
    const basePrice = Number(form.price);
    if (!form.name.trim() || !form.address.trim() || !form.typeId || !Number.isSafeInteger(basePrice) || basePrice <= 0) {
      setFormError('Điền tên, địa chỉ, loại chỗ nghỉ và giá VND nguyên lớn hơn 0.');
      return;
    }
    if (!isValidPropertyImageUrl(form.image)) {
      setFormError('URL ảnh bìa phải bắt đầu bằng https:// (hoặc http://localhost / http://127.0.0.1 trong môi trường dev).');
      return;
    }
    const latCheck = parseOptionalCoordinate(form.latitude, -90, 90);
    const lngCheck = parseOptionalCoordinate(form.longitude, -180, 180);
    if (!latCheck.valid || !lngCheck.valid) {
      setFormError('Tọa độ không hợp lệ: Vĩ độ trong khoảng [-90, 90] và Kinh độ trong khoảng [-180, 180].');
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      const payload = propertyWrite(form, editing);
      if (editing) await stayApi.partnerUpdateAccommodation(editing.accommodation.id, payload, token);
      else await stayApi.partnerCreateAccommodation(payload, token);
      setStatus('PENDING');
      setPage(0);
      properties.refresh();
      notify('Đã gửi chỗ nghỉ để quản trị viên kiểm duyệt.');
      setShowForm(false);
      setForm(emptyForm);
      setEditing(null);
    } catch (error) {
      setFormError(partnerError(error, 'Không thể tạo chỗ nghỉ.'));
      if (error instanceof ApiError && error.code === 'CONCURRENT_UPDATE') {
        setShowForm(false); setEditing(null); properties.refresh();
        setActionError('Chỗ nghỉ đã được cập nhật ở phiên khác. Danh sách đã làm mới; mở Chỉnh sửa để kiểm tra thông tin mới.');
      }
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
            disabled={submitting}
            onPress={() => { setShowForm(false); setFormError(''); }}
          />
        ) : (
          <PartnerActionButton
            title="Thêm chỗ nghỉ mới"
            icon={<Plus size={16} color="#FFFFFF" />}
            disabled={submitting}
            onPress={() => { setEditing(null); setForm(emptyForm); setFormError(''); setShowForm(true); }}
          />
        )
      }
    >
      {loadingEdit && <LoadingSkeleton light label="Đang tải thông tin chỗ nghỉ…" variant="compact" />}
      {actionError ? <PartnerNotice text={actionError} tone="danger" /> : null}

      {showForm && (
        <PartnerPanel heading={editing ? 'Chỉnh sửa chỗ nghỉ' : 'Đăng ký chỗ nghỉ mới'} subtitle="Thông tin được gửi lại để quản trị viên xét duyệt hiển thị trên StayFinder.">
          <PartnerLoadState {...catalog} retry={catalog.refresh} />
          {catalog.data && accommodationTypes.length === 0 ? (
            <PartnerNotice text="Chưa có loại chỗ nghỉ trong danh mục." tone="warning" />
          ) : null}
          {accommodationTypes.length > 0 && (
            <PartnerChoices disabled={submitting}
              label="Loại chỗ nghỉ"
              options={accommodationTypes.map((type) => [type.id, type.name])}
              selected={form.typeId}
              onSelect={(id) => update('typeId', id)}
            />
          )}
          <View style={[styles.formGrid, stacked && styles.stack]}>
            <View style={[styles.formCol, stacked && styles.stackItem]}>
              <LiveField light editable={!submitting} label="Tên chỗ nghỉ" value={form.name} onChangeText={(value) => update('name', value)} />
            </View>
            <View style={[styles.formCol, stacked && styles.stackItem]}>
              <LiveField light editable={!submitting} label="Giá từ mỗi đêm (VND)" keyboardType="numeric" value={form.price} onChangeText={(value) => update('price', value)} />
            </View>
          </View>
          <LiveField light editable={!submitting} label="Địa chỉ chi tiết" value={form.address} onChangeText={(value) => update('address', value)} />
          <View style={[styles.formGrid, stacked && styles.stack]}>
            <View style={[styles.formCol, stacked && styles.stackItem]}>
              <LiveField light editable={!submitting} label="Vĩ độ / Latitude (-90..90, tùy chọn)" keyboardType="numeric" value={form.latitude} onChangeText={(value) => update('latitude', value)} />
            </View>
            <View style={[styles.formCol, stacked && styles.stackItem]}>
              <LiveField light editable={!submitting} label="Kinh độ / Longitude (-180..180, tùy chọn)" keyboardType="numeric" value={form.longitude} onChangeText={(value) => update('longitude', value)} />
            </View>
          </View>
          <LiveField light editable={!submitting} label="Mô tả nổi bật" value={form.description} onChangeText={(value) => update('description', value)} />
          <LiveField light editable={!submitting} label="URL ảnh bìa (https:// hoặc http://127.0.0.1 dev)" value={form.image} onChangeText={(value) => update('image', value)} />
          {availableFeatures.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text style={styles.countText}>Tiện ích chỗ nghỉ ({form.featureIds.length} đã chọn)</Text>
              <View style={styles.formActions}>
                {availableFeatures.map((feat) => {
                  const selected = form.featureIds.includes(feat.id);
                  return (
                    <PartnerActionButton
                      key={feat.id}
                      title={`${selected ? '✓ ' : ''}${feat.name}`}
                      variant={selected ? 'primary' : 'secondary'}
                      disabled={submitting}
                      onPress={() => toggleFeature(feat.id)}
                    />
                  );
                })}
              </View>
            </View>
          )}
          <PartnerNotice
            tone="warning"
            text="Lưu ý kiểm duyệt: Khi lưu tạo mới hoặc chỉnh sửa thông tin / giá tham khảo, chỗ nghỉ sẽ chuyển về trạng thái Chờ duyệt (PENDING) cho đến khi Quản trị viên phê duyệt lại."
          />
          {formError ? <PartnerNotice text={formError} tone="danger" /> : null}
          <View style={styles.formActions}>
            <PartnerActionButton
              title={submitting ? 'Đang gửi…' : 'Gửi kiểm duyệt'}
              onPress={() => void create()}
              disabled={submitting || (!!editing && staleProperties) || !form.typeId || !catalog.data}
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
        <PartnerChoices disabled={submitting}
          options={FILTERS}
          selected={status}
          onSelect={(next) => { if (!submitting) { setStatus(next); setPage(0); setConfirmDeactivate(''); } }}
        />
        {properties.data ? (
          <Text style={styles.countText}>{items.length} chỗ nghỉ</Text>
        ) : null}
      </View>

      <PartnerLoadState {...properties} retry={properties.refresh} />

      {!properties.error && properties.data && items.length === 0 ? (
        <PartnerEmptyState
          icon={Building2}
          title="Chưa có chỗ nghỉ ở trạng thái này"
          description="Thử chuyển bộ lọc trạng thái hoặc thêm mới một chỗ nghỉ để bắt đầu mở bán phòng."
          action={!showForm ? (
            <PartnerActionButton
              title="Thêm chỗ nghỉ"
              icon={<Plus size={15} color="#FFFFFF" />}
              onPress={() => { setEditing(null); setForm(emptyForm); setFormError(''); setShowForm(true); }}
            />
          ) : undefined}
        />
      ) : (
        <View style={[styles.grid, stacked && styles.stack]}>
          {items.map((property) => {
            const badge = STATUS_META[property.status] ?? { label: property.status, tone: 'neutral' as PartnerBadgeTone };
            return (
              <PartnerPanel key={property.id} style={[styles.propertyCard, stacked && styles.stackItem]}>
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
                {apiEnabled && <View style={styles.formActions}>
                  <PartnerActionButton title="Chỉnh sửa" variant="secondary" disabled={submitting || staleProperties} onPress={() => void edit(property.id)} />
                  {property.status !== 'INACTIVE' && <PartnerActionButton title="Ngừng hoạt động" variant="secondary" disabled={submitting || staleProperties}
                    onPress={() => setConfirmDeactivate(property.id)} />}
                </View>}
                {confirmDeactivate === property.id && <View style={styles.formActions}>
                  <Text style={styles.descText}>Ngừng nhận đơn mới cho chỗ nghỉ này?</Text>
                  <PartnerActionButton title="Xác nhận ngừng" disabled={submitting || staleProperties} onPress={() => void deactivate(property.id, property.version)} />
                  <PartnerActionButton title="Hủy" variant="secondary" disabled={submitting} onPress={() => setConfirmDeactivate('')} />
                </View>}
              </PartnerPanel>
            );
          })}
        </View>
      )}

      <PartnerPageControls page={page} totalPages={capPaginationPages(properties.data?.totalPages ?? 0, 20)} onPage={(next) => { if (!submitting) { setPage(next); setConfirmDeactivate(''); } }} />
    </PartnerScreen>
  );
}

const family = TYPOGRAPHY.families;
const styles = StyleSheet.create({
  stack: { flexDirection: 'column' },
  stackItem: { flex: 0, flexBasis: 'auto', width: '100%', minWidth: 0 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  countText: { color: PARTNER_THEME.muted, fontFamily: family.medium, fontSize: 14 },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  formCol: { flex: 1, minWidth: 240 },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  propertyCard: { flexGrow: 1, flexBasis: 340, flexShrink: 1, maxWidth: '100%', justifyContent: 'space-between' },
  cardTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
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
  addressText: { color: PARTNER_THEME.subtle, fontFamily: family.regular, fontSize: 14, flex: 1 },
  descText: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 14, lineHeight: 20 },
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
  priceLabel: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 12 },
  priceValue: { color: PARTNER_THEME.primary, fontFamily: family.bold, fontSize: 18, fontVariant: ['tabular-nums'] },
  priceUnit: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 12 },
});
