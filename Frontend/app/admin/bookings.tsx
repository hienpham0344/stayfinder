import { StayEvents } from '../../components/booking/StayEvents';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/ui/AppText';
import { useScreenLayout } from '../../components/ui/useScreenLayout';
import { CalendarCheck, CreditCard, ShieldAlert, ShieldCheck, Wallet } from '../../constants/icons';
import { TYPOGRAPHY } from '../../constants/tokens';
import { useLiveState } from '../../state/LiveState';
import { AdminBookingsTab, AdminPaymentsTab } from '../../components/admin/AdminBookingsPaymentsTabs';
import { AdminAnomaliesTab } from '../../components/admin/AdminAnomaliesTab';
import { AdminRefundsTab } from '../../components/admin/AdminRefundsTab';
import { AdminTransfersReconTab } from '../../components/admin/AdminTransfersReconTab';
import { AdminAuditJobsTab } from '../../components/admin/AdminAuditJobsTab';

type AdminOpsSection =
  | 'STAYS'
  | 'BOOKINGS'
  | 'PAYMENTS'
  | 'ANOMALIES'
  | 'REFUNDS'
  | 'TRANSFERS'
  | 'AUDIT_JOBS';

const SECTIONS: { id: AdminOpsSection; label: string; icon: typeof CalendarCheck }[] = [
  { id: 'BOOKINGS', label: 'Đơn đặt phòng', icon: CalendarCheck },
  { id: 'STAYS', label: 'Thông báo lưu trú', icon: CalendarCheck },
  { id: 'PAYMENTS', label: 'Sổ cái thanh toán', icon: CreditCard },
  { id: 'ANOMALIES', label: 'Đối soát & Bất thường', icon: ShieldAlert },
  { id: 'REFUNDS', label: 'Hoàn tiền', icon: Wallet },
  { id: 'TRANSFERS', label: 'Giao dịch chuyển khoản', icon: CreditCard },
  { id: 'AUDIT_JOBS', label: 'Kiểm toán & Hàng đợi lỗi', icon: ShieldCheck },
];

export default function AdminBookingsAndPaymentsScreen() {
  const { gutter } = useScreenLayout();
  const { token } = useLiveState();
  const [section, setSection] = useState<AdminOpsSection>('BOOKINGS');
  const [reloadNonce, setReloadNonce] = useState(0);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={styles.scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text accessibilityRole="header" style={styles.pageTitle}>Vận hành Đơn đặt, Tài chính & Đối soát</Text>
            <Text style={styles.pageSubtitle}>
              Quản lý đơn đặt phòng, đối soát biến động SePay, duyệt hoàn tiền, kiểm toán và khôi phục hàng đợi lỗi
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => setReloadNonce((n) => n + 1)}
            style={styles.refreshBtn}
          >
            <Text style={styles.refreshBtnText}>Làm mới tab</Text>
          </Pressable>
        </View>

        {!token && (
          <Text style={styles.pageSubtitle}>Đăng nhập bằng tài khoản quản trị để thao tác vận hành và đối soát.</Text>
        )}

        <View style={styles.sectionSwitchRow}>
          {SECTIONS.map(({ id, label, icon: Icon }) => {
            const active = section === id;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setSection(id)}
                style={[styles.sectionTab, active && styles.sectionTabActive]}
              >
                <Icon size={16} color={active ? '#FFFFFF' : '#374151'} />
                <Text style={[styles.sectionTabText, active && styles.sectionTabTextActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        {section === 'STAYS' && token && <StayEvents key={reloadNonce} token={token} admin />}
        {section === 'BOOKINGS' && <AdminBookingsTab key={`bookings-${reloadNonce}`} token={token} />}
        {section === 'PAYMENTS' && <AdminPaymentsTab key={`payments-${reloadNonce}`} token={token} />}
        {section === 'ANOMALIES' && <AdminAnomaliesTab key={`anomalies-${reloadNonce}`} token={token} />}
        {section === 'REFUNDS' && <AdminRefundsTab key={`refunds-${reloadNonce}`} token={token} />}
        {section === 'TRANSFERS' && <AdminTransfersReconTab key={`transfers-${reloadNonce}`} token={token} />}
        {section === 'AUDIT_JOBS' && <AdminAuditJobsTab key={`audit-${reloadNonce}`} token={token} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#F9FAFB' },
  content: { paddingVertical: 24, gap: 18, maxWidth: 1440, width: '100%', alignSelf: 'center' },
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
  sectionSwitchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sectionTab: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTabActive: { backgroundColor: '#111827', borderColor: '#111827' },
  sectionTabText: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13, color: '#374151' },
  sectionTabTextActive: { color: '#FFFFFF' },
});
