import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { TYPOGRAPHY } from '../../constants/tokens';
import {
  clearReasonById,
  computeAdminPagination,
  formatAdminTimestamp,
  updateReasonsById,
} from '../../utils/adminModerationState.ts';

export { clearReasonById, formatAdminTimestamp, updateReasonsById };

export function AdminPagination({
  page,
  totalPages,
  pageSize = 20,
  disabled = false,
  onPage,
}: {
  page: number;
  totalPages: number;
  pageSize?: number;
  disabled?: boolean;
  onPage: (nextPage: number) => void;
}) {
  const { cappedTotal, isCapped, canPrev: rawPrev, canNext: rawNext, displayTotal } = computeAdminPagination(page, totalPages, pageSize);
  if (cappedTotal <= 1 && page <= 0) return null;
  const canPrev = !disabled && rawPrev;
  const canNext = !disabled && rawNext;
  return (
    <View style={adminStyles.paginationRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !canPrev }}
        disabled={!canPrev}
        onPress={() => onPage(Math.max(0, page - 1))}
        style={[adminStyles.pageBtn, !canPrev && adminStyles.btnDisabled]}
      >
        <Text style={adminStyles.pageBtnText}>Trang trước</Text>
      </Pressable>
      <Text style={adminStyles.pageIndicator}>
        Trang {page + 1} / {displayTotal}
        {isCapped ? ' (giới hạn 10.000 dòng đầu)' : ''}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !canNext }}
        disabled={!canNext}
        onPress={() => onPage(page + 1)}
        style={[adminStyles.pageBtn, !canNext && adminStyles.btnDisabled]}
      >
        <Text style={adminStyles.pageBtnText}>Trang sau</Text>
      </Pressable>
    </View>
  );
}

export const adminStyles = StyleSheet.create({
  cardContainer: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E5E7EB', padding: 16, gap: 14 },
  filterBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  tabsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: '#D1D5DB', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  chipActive: { backgroundColor: '#4648D4', borderColor: '#4648D4' },
  chipText: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13, color: '#374151' },
  chipTextActive: { color: '#FFFFFF' },
  input: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#D1D5DB', backgroundColor: '#FFFFFF', color: '#111827', fontFamily: TYPOGRAPHY.families.regular, fontSize: 14 },
  listStack: { gap: 12 },
  itemCard: { borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#F9FAFB', padding: 14, gap: 10 },
  itemHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  itemTitle: { fontFamily: TYPOGRAPHY.families.bold, fontSize: 15, color: '#111827' },
  itemMeta: { fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, color: '#4B5563' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1 },
  badgeText: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 12 },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  metricBlock: { minWidth: 130, gap: 2 },
  metricLabel: { fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, color: '#6B7280' },
  metricPrimary: { fontFamily: TYPOGRAPHY.families.bold, fontSize: 15, color: '#111827' },
  metricValue: { fontFamily: TYPOGRAPHY.families.medium, fontSize: 13, color: '#1F2937' },
  noteText: { fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, color: '#374151' },
  errorBanner: { padding: 12, borderRadius: 10, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  errorText: { fontFamily: TYPOGRAPHY.families.medium, fontSize: 13, color: '#B91C1C', flex: 1 },
  emptyBox: { paddingVertical: 28, alignItems: 'center', gap: 6 },
  emptyTitle: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 16, color: '#111827' },
  emptySubtitle: { fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, color: '#6B7280', textAlign: 'center' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  primaryBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#4648D4', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13, color: '#FFFFFF' },
  dangerBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#B91C1C', alignItems: 'center', justifyContent: 'center' },
  secondaryBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: '#D1D5DB', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  secondaryBtnText: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13, color: '#1F2937' },
  btnDisabled: { opacity: 0.45 },
  paginationRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingTop: 8 },
  pageBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: '#D1D5DB', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  pageBtnText: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13, color: '#111827' },
  pageIndicator: { fontFamily: TYPOGRAPHY.families.medium, fontSize: 13, color: '#4B5563' },
});
