import { useScreenLayout } from '../../components/ui/useScreenLayout';
import { AppText as Text } from '../../components/ui/AppText';
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  PARTNER_THEME,
  PartnerActionButton,
  PartnerBadge,
  PartnerChoices,
  PartnerEmptyState,
  PartnerLoadState,
  PartnerPageControls,
  partnerError,
  usePartnerPage,
  PartnerNotice,
  PartnerPanel,
  PartnerScreen,
  PartnerStatCard,
} from '../../components/dashboard/PartnerWorkspace';
import { formatVnd, LiveField } from '../../components/live/LiveUi';
import { CalendarDays, Gift, Plus, Sparkles, Tag, TrendingUp, X } from '../../constants/icons';
import { TYPOGRAPHY } from '../../constants/tokens';
import { apiEnabled, ApiError, stayApi } from '../../services/api';
import { useAppNotice } from '../../components/ui/AppNotice';
import { useLiveState } from '../../state/LiveState';
import { validIsoDate, vietnamDate } from '../../components/partner/partnerForms';

type PartnerPromo = {
  id: string;
  code: string;
  title: string;
  discountPercent: number;
  minSpend: number;
  used: number;
  limit: number;
  validUntil: string;
  active: boolean;
  accommodationName?: string;
  version?: number;
  reserved?: number;
};

const INITIAL_PROMOS: PartnerPromo[] = [
  {
    id: 'pr-1',
    code: 'STAYDANANG20',
    title: 'Ưu đãi mùa lễ hội biển Mỹ Khê',
    discountPercent: 20,
    minSpend: 3000000,
    used: 34,
    limit: 100,
    validUntil: '31/12/2026',
    active: true,
  },
  {
    id: 'pr-2',
    code: 'WEEKEND15',
    title: 'Giảm 15% đặt phòng cuối tuần',
    discountPercent: 15,
    minSpend: 2000000,
    used: 62,
    limit: 80,
    validUntil: '15/01/2027',
    active: true,
  },
  {
    id: 'pr-3',
    code: 'EARLYBIRD10',
    title: 'Đặt sớm trước 14 ngày',
    discountPercent: 10,
    minSpend: 1500000,
    used: 45,
    limit: 50,
    validUntil: '20/11/2026',
    active: false,
  },
];

export default function PartnerPromotionsScreen() {
  const { width, fontScale } = useScreenLayout();
  const stacked = width < 768 || fontScale >= 1.3;
  const { token } = useLiveState();
  const [demoPromos, setDemoPromos] = useState<PartnerPromo[]>(apiEnabled ? [] : INITIAL_PROMOS);
  const [showForm, setShowForm] = useState(false);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [discount, setDiscount] = useState('15');
  const [minSpend, setMinSpend] = useState('2000000');
  const [usageLimit, setUsageLimit] = useState('50');
  const [validUntil, setValidUntil] = useState(vietnamDate(new Date(Date.now() + 30 * 86400000)));
  const [propertyId, setPropertyId] = useState('');
  const [propertyPage, setPropertyPage] = useState(0);
  const [page, setPage] = useState(0);
  const [error, setError] = useState('');
  const notify = useAppNotice();
  const [busy, setBusy] = useState(false);
  const properties = usePartnerPage(apiEnabled ? token : null, propertyPage, stayApi.partnerAccommodations, setPropertyPage);
  const load = useCallback((currentToken: string, currentPage: number) => stayApi.partnerPromotions(currentToken, currentPage, propertyId || undefined), [propertyId]);
  const resource = usePartnerPage(apiEnabled ? token : null, page, load, setPage);
  const promos: PartnerPromo[] = apiEnabled ? (resource.data?.content ?? []).map((item) => ({ ...item, limit: item.usageLimit })) : demoPromos;
  const activeCount = promos.filter((promo) => promo.active && (!apiEnabled || promo.validUntil >= vietnamDate())).length;
  const totalUsed = promos.reduce((sum, promo) => sum + promo.used, 0);
  const avgDiscount = promos.length ? Math.round(promos.reduce((sum, promo) => sum + promo.discountPercent, 0) / promos.length) : 0;
  const stalePromos = resource.refreshing || !!resource.error;
  const hasData = !apiEnabled || !!resource.data;

  const createPromo = async () => {
    if (busy || (apiEnabled && !token)) return;
    const percent = Number(discount), minimum = Number(minSpend), limit = Number(usageLimit);
    if (!code.trim() || !title.trim() || !Number.isInteger(percent) || percent < 1 || percent > 80
        || !Number.isSafeInteger(minimum) || minimum < 0 || !Number.isSafeInteger(limit) || limit < 1
        || !validIsoDate(validUntil) || validUntil < vietnamDate() || (apiEnabled && !propertyId)) {
      setError('Chọn chỗ nghỉ, nhập mã/tên chương trình, mức giảm nguyên 1–80%, đơn tối thiểu không âm, lượt dùng dương và ngày hết hạn hợp lệ.');
      return;
    }
    setBusy(true); setError('');
    try {
      const request = { accommodationId: propertyId, code: code.trim().toUpperCase(), title: title.trim(),
        discountPercent: percent, minSpend: minimum, usageLimit: limit, validUntil };
      if (apiEnabled && token) { await stayApi.createPartnerPromotion(request, token); setPage(0); resource.refresh(); }
      else setDemoPromos((current) => [{ ...request, id: `pr-${Date.now()}`, used: 0, limit, active: true }, ...current]);
      setShowForm(false); setCode(''); setTitle(''); notify(`Đã tạo và kích hoạt mã khuyến mãi ${request.code}.`);
    } catch (failure) { setError(partnerError(failure, 'Không thể tạo mã khuyến mãi.')); }
    finally { setBusy(false); }
  };

  const togglePromo = async (promo: PartnerPromo) => {
    if (stalePromos || busy || (apiEnabled && !token)) return;
    setBusy(true); setError('');
    try {
      if (apiEnabled && token) {
        await stayApi.setPartnerPromotionActive(promo.id, { active: !promo.active, version: promo.version! }, token);
        resource.refresh();
      } else setDemoPromos((current) => current.map((item) => item.id === promo.id ? { ...item, active: !item.active } : item));
      notify(promo.active ? 'Đã tạm dừng mã. Giá các đơn đang giữ được giữ nguyên.' : 'Đã kích hoạt lại mã khuyến mãi.');
    } catch (failure) {
      setError(partnerError(failure, 'Không thể cập nhật mã khuyến mãi.'));
      if (failure instanceof ApiError && failure.code === 'CONCURRENT_UPDATE') resource.refresh();
    } finally { setBusy(false); }
  };

  return (
    <PartnerScreen title="Mã khuyến mãi" description="Tạo mã ưu đãi riêng cho từng chỗ nghỉ. Khách có thể dùng cùng voucher đổi điểm."
      action={<PartnerActionButton title={showForm ? 'Đóng biểu mẫu' : 'Tạo mã khuyến mãi'}
        variant={showForm ? 'secondary' : 'primary'} disabled={busy}
        icon={showForm ? <X size={15} color={PARTNER_THEME.ink} /> : <Plus size={16} color="#FFFFFF" />}
        onPress={() => { setShowForm(!showForm); setError(''); }} />}>
      {apiEnabled && <PartnerPanel heading="Chỗ nghỉ áp dụng">
        <PartnerLoadState {...properties} retry={properties.refresh} />
        <PartnerChoices disabled={busy} selected={propertyId} options={[
          ['', 'Tất cả chỗ nghỉ'], ...(properties.data?.content ?? []).map((property) => [property.id, property.name] as const),
        ]} onSelect={(id) => { if (!busy) { setPropertyId(id); setPage(0); setError(''); } }} />
        <PartnerPageControls page={propertyPage} totalPages={properties.data?.totalPages ?? 0} onPage={(next) => {
          if (!busy) { setPropertyPage(next); setPropertyId(''); setPage(0); }
        }} />
        {showForm && !propertyId && <PartnerNotice text="Chọn một chỗ nghỉ trước khi tạo mã." tone="info" />}
      </PartnerPanel>}
      <View style={styles.kpiGrid}>
        <PartnerStatCard label={apiEnabled ? 'Đang chạy (trang này)' : 'Chương trình đang chạy'} value={hasData ? String(activeCount) : '—'} icon={Sparkles} tone="success" />
        <PartnerStatCard label={apiEnabled ? 'Lượt dùng (trang này)' : 'Tổng lượt áp dụng'} value={hasData ? String(totalUsed) : '—'} icon={TrendingUp} tone="info" />
        <PartnerStatCard label={apiEnabled ? 'Giảm trung bình (trang này)' : 'Mức giảm trung bình'} value={hasData ? `${avgDiscount}%` : '—'} icon={Gift} tone="warning" />
      </View>
      {error ? <PartnerNotice text={error} tone="danger" /> : null}
      {showForm && <PartnerPanel heading="Tạo mã khuyến mãi" subtitle="Mã áp dụng cho một chỗ nghỉ. Điều kiện đơn tối thiểu tính theo giá gốc; hạn dùng đến hết ngày theo giờ Việt Nam.">
        <View style={[styles.formGrid, stacked && styles.stack]}>
          <View style={[styles.formCol, stacked && styles.stackItem]}><LiveField light editable={!busy} label="Mã khuyến mãi" value={code} onChangeText={setCode} /></View>
          <View style={[styles.formCol, stacked && styles.stackItem]}><LiveField light editable={!busy} label="Tên chương trình" value={title} onChangeText={setTitle} /></View>
        </View>
        <View style={[styles.formGrid, stacked && styles.stack]}>
          <View style={[styles.formColSmall, stacked && styles.stackItem]}><LiveField light editable={!busy} label="Giảm (%)" keyboardType="numeric" value={discount} onChangeText={setDiscount} /></View>
          <View style={[styles.formColSmall, stacked && styles.stackItem]}><LiveField light editable={!busy} label="Đơn tối thiểu (VND)" keyboardType="numeric" value={minSpend} onChangeText={setMinSpend} /></View>
          <View style={[styles.formColSmall, stacked && styles.stackItem]}><LiveField light editable={!busy} label="Giới hạn lượt dùng" keyboardType="numeric" value={usageLimit} onChangeText={setUsageLimit} /></View>
          <View style={[styles.formColSmall, stacked && styles.stackItem]}><LiveField light editable={!busy} label="Hạn sử dụng (YYYY-MM-DD)" value={validUntil} onChangeText={setValidUntil} /></View>
        </View>
        <View style={styles.formActions}>
          <PartnerActionButton title={busy ? 'Đang tạo…' : 'Kích hoạt ngay'} disabled={busy || (apiEnabled && !propertyId)} onPress={() => void createPromo()} />
          <PartnerActionButton title="Hủy" variant="secondary" disabled={busy} onPress={() => { setShowForm(false); setError(''); }} />
        </View>
      </PartnerPanel>}
      {apiEnabled && <PartnerLoadState {...resource} retry={resource.refresh} />}
      {!resource.loading && !resource.error && promos.length === 0 && <PartnerEmptyState icon={Gift} title="Chưa có mã khuyến mãi"
        description="Tạo mã đầu tiên cho chỗ nghỉ của bạn." />}
      <View style={[styles.grid, stacked && styles.stack]}>{promos.map((promo) => {
        const pct = Math.min(100, Math.round(promo.used / Math.max(1, promo.limit) * 100));
        const expired = apiEnabled && promo.validUntil < vietnamDate();
        return <PartnerPanel key={promo.id} style={[styles.promoCard, stacked && styles.stackItem]}>
          <View style={styles.cardTop}><View style={styles.codePill}><Tag size={14} color={PARTNER_THEME.primary} /><Text style={styles.codeText}>{promo.code}</Text></View>
            <PartnerBadge label={expired ? 'Hết hạn' : promo.active ? 'Đang hoạt động' : 'Tạm dừng'} tone={expired ? 'warning' : promo.active ? 'success' : 'neutral'} />
          </View>
          <View style={styles.cardBody}>
            <Text style={styles.promoTitle}>{promo.title}</Text>
            {promo.accommodationName && <Text style={styles.minSpendText}>{promo.accommodationName}</Text>}
            <View style={styles.discountRow}><Text style={styles.discountBig}>Giảm {promo.discountPercent}%</Text><Text style={styles.minSpendText}>Đơn từ {formatVnd(promo.minSpend)}</Text></View>
            <View style={styles.dateRow}><CalendarDays size={13} color={PARTNER_THEME.muted} /><Text style={styles.dateText}>Hiệu lực đến {promo.validUntil}</Text></View>
          </View>
          <View style={styles.progressSection}>
            <View style={styles.progressHeader}><Text style={styles.progressLabel}>Lượt đã thanh toán</Text><Text style={styles.progressValue}>{promo.used} / {promo.limit} lượt ({pct}%)</Text></View>
            <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${pct}%` }]} /></View>
            {!!promo.reserved && <Text style={styles.dateText}>{promo.reserved} lượt đang giữ cho đơn chờ thanh toán</Text>}
          </View>
          <View style={styles.cardFooter}><PartnerActionButton title={promo.active ? 'Tạm dừng' : 'Kích hoạt lại'}
            variant={promo.active ? 'secondary' : 'soft'} disabled={busy || stalePromos || (expired && !promo.active)} onPress={() => void togglePromo(promo)} /></View>
        </PartnerPanel>;
      })}</View>
      {apiEnabled && <PartnerPageControls page={page} totalPages={resource.data?.totalPages ?? 0} onPage={(next) => { if (!busy) setPage(next); }} />}
    </PartnerScreen>
  );
}

const family = TYPOGRAPHY.families;
const styles = StyleSheet.create({
  stack: { flexDirection: 'column' },
  stackItem: { flex: 0, flexBasis: 'auto', width: '100%', minWidth: 0 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  formCol: { flex: 1.3, minWidth: 220 },
  formColSmall: { flex: 0.8, minWidth: 150 },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  promoCard: { flexGrow: 1, flexBasis: 320, flexShrink: 1, maxWidth: '100%', justifyContent: 'space-between' },
  cardTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  codePill: {
    minWidth: 0, maxWidth: '100%', flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: PARTNER_THEME.primarySoft,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PARTNER_THEME.primary,
  },
  codeText: { flexShrink: 1, color: PARTNER_THEME.primary, fontFamily: family.bold, fontSize: 14, letterSpacing: 0.5 },
  cardBody: { gap: 8 },
  promoTitle: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 16, lineHeight: 22 },
  discountRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 },
  discountBig: { color: PARTNER_THEME.primary, fontFamily: family.bold, fontSize: 22 },
  minSpendText: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 14 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dateText: { flexShrink: 1, color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 12 },
  progressSection: { gap: 6 },
  progressHeader: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
  progressLabel: { color: PARTNER_THEME.muted, fontFamily: family.medium, fontSize: 12 },
  progressValue: { color: PARTNER_THEME.ink, fontFamily: family.semibold, fontSize: 12, fontVariant: ['tabular-nums'] },
  progressTrack: { height: 7, borderRadius: 999, backgroundColor: '#E5E7EB', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999, backgroundColor: PARTNER_THEME.primary },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: PARTNER_THEME.border,
  },
});
