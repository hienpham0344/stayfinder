import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  PARTNER_THEME,
  PartnerActionButton,
  PartnerBadge,
  PartnerNotice,
  PartnerPanel,
  PartnerScreen,
  PartnerStatCard,
} from '../../components/dashboard/PartnerWorkspace';
import { formatVnd, LiveField } from '../../components/live/LiveUi';
import { CalendarDays, Gift, Plus, Sparkles, Tag, TrendingUp, X } from '../../constants/icons';
import { TYPOGRAPHY } from '../../constants/tokens';
import { apiEnabled } from '../../services/api';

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
  const [promos, setPromos] = useState<PartnerPromo[]>(INITIAL_PROMOS);
  const [showForm, setShowForm] = useState(false);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [discount, setDiscount] = useState('15');
  const [minSpend, setMinSpend] = useState('2000000');
  const [validUntil, setValidUntil] = useState('31/12/2026');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const activeCount = promos.filter((p) => p.active).length;
  const totalUsed = promos.reduce((sum, p) => sum + p.used, 0);
  const avgDiscount = promos.length > 0
    ? Math.round(promos.reduce((sum, p) => sum + p.discountPercent, 0) / promos.length)
    : 0;

  const createPromo = () => {
    const percent = Number(discount);
    const min = Number(minSpend);
    if (!code.trim() || !title.trim() || !Number.isFinite(percent) || percent < 1 || percent > 80 || !Number.isFinite(min) || min < 0) {
      setError('Nhập mã voucher, tên chương trình, mức giảm từ 1–80% và đơn tối thiểu hợp lệ.');
      return;
    }
    const created: PartnerPromo = {
      id: `pr-${Date.now()}`,
      code: code.trim().toUpperCase(),
      title: title.trim(),
      discountPercent: percent,
      minSpend: min,
      used: 0,
      limit: 50,
      validUntil: validUntil.trim() || '31/12/2026',
      active: true,
    };
    setPromos((current) => [created, ...current]);
    setShowForm(false);
    setCode('');
    setTitle('');
    setError('');
    setNotice(`Đã tạo và kích hoạt mã khuyến mãi ${created.code}.`);
  };

  const togglePromo = (id: string) => {
    setPromos((current) => current.map((p) => (p.id === id ? { ...p, active: !p.active } : p)));
  };

  return (
    <PartnerScreen
      title="Khuyến mãi & Voucher"
      description="Tạo mã ưu đãi riêng cho chỗ nghỉ để tăng tỉ lệ lấp đầy phòng mùa thấp điểm và cuối tuần."
      action={
        showForm ? (
          <PartnerActionButton
            title="Đóng biểu mẫu"
            variant="secondary"
            icon={<X size={15} color={PARTNER_THEME.ink} />}
            onPress={() => { setShowForm(false); setError(''); }}
          />
        ) : (
          <PartnerActionButton
            title="Tạo mã khuyến mãi"
            icon={<Plus size={16} color="#FFFFFF" />}
            onPress={() => { setShowForm(true); setNotice(''); }}
          />
        )
      }
    >
      {apiEnabled ? (
        <PartnerNotice
          text="Chức năng quản lý voucher riêng cho đối tác đang hiển thị ở chế độ xem trước. Đối tác cũng có thể chỉnh trực tiếp giá mỗi đêm trong Phòng & Bảng giá."
          tone="info"
        />
      ) : null}

      <View style={styles.kpiGrid}>
        <PartnerStatCard label="Chương trình đang chạy" value={String(activeCount)} hint="Đang mở" icon={Sparkles} tone="success" />
        <PartnerStatCard label="Tổng lượt áp dụng" value={String(totalUsed)} hint="Đơn đã dùng" icon={TrendingUp} tone="info" />
        <PartnerStatCard label="Mức ưu đãi trung bình" value={`${avgDiscount}%`} hint="Hấp dẫn" icon={Gift} tone="warning" />
      </View>

      {notice ? <PartnerNotice text={notice} tone="success" /> : null}

      {showForm && (
        <PartnerPanel heading="Tạo chương trình ưu đãi mới" subtitle="Khách hàng có thể nhập mã này tại bước thanh toán đặt phòng.">
          <View style={styles.formGrid}>
            <View style={styles.formCol}>
              <LiveField label="Mã voucher (VD: TET2027)" value={code} onChangeText={setCode} />
            </View>
            <View style={styles.formCol}>
              <LiveField label="Tên chương trình" value={title} onChangeText={setTitle} />
            </View>
          </View>
          <View style={styles.formGrid}>
            <View style={styles.formColSmall}>
              <LiveField label="Mức giảm (%)" keyboardType="numeric" value={discount} onChangeText={setDiscount} />
            </View>
            <View style={styles.formCol}>
              <LiveField label="Đơn tối thiểu (VND)" keyboardType="numeric" value={minSpend} onChangeText={setMinSpend} />
            </View>
            <View style={styles.formColSmall}>
              <LiveField label="Hạn sử dụng" value={validUntil} onChangeText={setValidUntil} />
            </View>
          </View>
          {error ? <PartnerNotice text={error} tone="danger" /> : null}
          <View style={styles.formActions}>
            <PartnerActionButton title="Kích hoạt ngay" onPress={createPromo} />
            <PartnerActionButton title="Hủy" variant="secondary" onPress={() => { setShowForm(false); setError(''); }} />
          </View>
        </PartnerPanel>
      )}

      <View style={styles.grid}>
        {promos.map((promo) => {
          const pct = Math.min(100, Math.round((promo.used / Math.max(1, promo.limit)) * 100));
          return (
            <PartnerPanel key={promo.id} style={styles.promoCard}>
              <View style={styles.cardTop}>
                <View style={styles.codePill}>
                  <Tag size={14} color={PARTNER_THEME.primary} />
                  <Text style={styles.codeText}>{promo.code}</Text>
                </View>
                <PartnerBadge label={promo.active ? 'Đang hoạt động' : 'Tạm dừng'} tone={promo.active ? 'success' : 'neutral'} />
              </View>

              <View style={styles.cardBody}>
                <Text style={styles.promoTitle}>{promo.title}</Text>
                <View style={styles.discountRow}>
                  <Text style={styles.discountBig}>Giảm {promo.discountPercent}%</Text>
                  <Text style={styles.minSpendText}>Đơn từ {formatVnd(promo.minSpend)}</Text>
                </View>
                <View style={styles.dateRow}>
                  <CalendarDays size={13} color={PARTNER_THEME.muted} />
                  <Text style={styles.dateText}>Hiệu lực đến {promo.validUntil}</Text>
                </View>
              </View>

              <View style={styles.progressSection}>
                <View style={styles.progressHeader}>
                  <Text style={styles.progressLabel}>Lượt sử dụng</Text>
                  <Text style={styles.progressValue}>{promo.used} / {promo.limit} lượt ({pct}%)</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${pct}%` }]} />
                </View>
              </View>

              <View style={styles.cardFooter}>
                <PartnerActionButton
                  title={promo.active ? 'Tạm dừng' : 'Kích hoạt lại'}
                  variant={promo.active ? 'secondary' : 'soft'}
                  onPress={() => togglePromo(promo.id)}
                />
              </View>
            </PartnerPanel>
          );
        })}
      </View>
    </PartnerScreen>
  );
}

const family = TYPOGRAPHY.families;
const styles = StyleSheet.create({
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  formCol: { flex: 1.3, minWidth: 220 },
  formColSmall: { flex: 0.8, minWidth: 150 },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  promoCard: { flexGrow: 1, flexBasis: 320, justifyContent: 'space-between' },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  codePill: {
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
  codeText: { color: PARTNER_THEME.primary, fontFamily: family.bold, fontSize: 13, letterSpacing: 0.5 },
  cardBody: { gap: 8 },
  promoTitle: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 16, lineHeight: 22 },
  discountRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 },
  discountBig: { color: PARTNER_THEME.primary, fontFamily: family.bold, fontSize: 22 },
  minSpendText: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 13 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dateText: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 12 },
  progressSection: { gap: 6 },
  progressHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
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
