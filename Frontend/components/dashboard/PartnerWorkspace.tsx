import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { COLORS, TYPOGRAPHY } from '../../constants/tokens';
import type { ApiPage } from '../../services/api';

export type PartnerBadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export const PARTNER_THEME = {
  primary: '#00685C',
  primaryHover: '#0F766E',
  primarySoft: '#F0FDFA',
  primaryBorder: '#99F6E4',
  dark: '#042F2E',
  ink: '#111827',
  muted: '#6B7280',
  subtle: '#4B5563',
  canvas: '#F9FAFB',
  surface: '#FFFFFF',
  surfaceMuted: '#F8FAFC',
  border: '#E5E7EB',
  borderStrong: '#D1D5DB',
} as const;

const BADGE_STYLES: Record<PartnerBadgeTone, { bg: string; text: string; border: string }> = {
  success: { bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' },
  warning: { bg: '#FFFBEB', text: '#B45309', border: '#FDE68A' },
  danger: { bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA' },
  info: { bg: '#F0FDFA', text: '#0F766E', border: '#99F6E4' },
  neutral: { bg: '#F3F4F6', text: '#4B5563', border: '#E5E7EB' },
};

const cardShadow: ViewStyle = Platform.select<ViewStyle>({
  web: { boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05), 0 1px 2px rgba(15, 23, 42, 0.03)' } as ViewStyle,
  default: { shadowColor: '#0F172A', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 3, elevation: 1 },
}) ?? {};

export function partnerError(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function usePartnerResource<T>(token: string | null, load: (token: string) => Promise<T>) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ token: string; revision: number; load: typeof load; data?: T; error?: string } | null>(null);

  useEffect(() => {
    if (!token) {
      setResult(null);
      return;
    }
    let active = true;
    void load(token).then((data) => {
      if (active) setResult({ token, revision, load, data });
    }).catch((error: unknown) => {
      if (active) setResult({ token, revision, load, error: partnerError(error, 'Không thể tải dữ liệu.') });
    });
    return () => { active = false; };
  }, [token, revision, load]);

  const current = result?.token === token && result.revision === revision && result.load === load
    ? result : null;

  return { data: current?.data, error: current?.error, loading: Boolean(token) && !current, refresh: () => setRevision((value) => value + 1) };
}

export function usePartnerPage<T>(token: string | null, page: number, load: (token: string, page: number) => Promise<ApiPage<T>>) {
  const loadPage = useCallback((currentToken: string) => load(currentToken, page), [load, page]);
  return usePartnerResource(token, loadPage);
}

export function PartnerScreen({ title, description, action, children }: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          {description ? <Text style={styles.description}>{description}</Text> : null}
        </View>
        {action ? <View style={styles.headerAction}>{action}</View> : null}
      </View>
      {children}
    </ScrollView>
  );
}

export function PartnerBadge({ label, tone = 'neutral' }: { label: string; tone?: PartnerBadgeTone }) {
  const palette = BADGE_STYLES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <Text style={[styles.badgeText, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

export function PartnerActionButton({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  icon,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'soft' | 'ghost';
  disabled?: boolean;
  icon?: React.ReactNode;
}) {
  const buttonStyle =
    variant === 'primary' ? styles.btnPrimary
    : variant === 'soft' ? styles.btnSoft
    : variant === 'ghost' ? styles.btnGhost
    : styles.btnSecondary;
  const textStyle =
    variant === 'primary' ? styles.btnTextPrimary
    : variant === 'soft' ? styles.btnTextSoft
    : styles.btnTextSecondary;

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btnBase,
        buttonStyle,
        disabled && styles.btnDisabled,
        pressed && !disabled && styles.btnPressed,
      ]}
    >
      {icon}
      <Text style={[styles.btnTextBase, textStyle]}>{title}</Text>
    </Pressable>
  );
}

export function PartnerStatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'info',
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ComponentType<{ size: number; color: string }>;
  tone?: PartnerBadgeTone;
}) {
  const palette = BADGE_STYLES[tone];
  return (
    <View style={[styles.statCard, cardShadow]}>
      <View style={styles.statTop}>
        <View style={[styles.statIconWrap, { backgroundColor: palette.bg, borderColor: palette.border }]}>
          <Icon size={18} color={palette.text} />
        </View>
        {hint ? <PartnerBadge label={hint} tone={tone} /> : null}
      </View>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

export function PartnerPanel({ heading, subtitle, badge, headerRight, children, style }: {
  heading?: string;
  subtitle?: string;
  badge?: React.ReactNode;
  headerRight?: React.ReactNode;
  children?: React.ReactNode;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.card, cardShadow, style]}>
      {(heading || subtitle || badge || headerRight) && (
        <View style={styles.cardHeader}>
          <View style={styles.cardHeaderLeft}>
            <View style={styles.cardTitleRow}>
              {heading ? <Text accessibilityRole="header" style={styles.heading}>{heading}</Text> : null}
              {badge}
            </View>
            {subtitle ? <Text style={styles.body}>{subtitle}</Text> : null}
          </View>
          {headerRight}
        </View>
      )}
      {children}
    </View>
  );
}

export function PartnerChoices<T extends string>({ label, options, selected, onSelect }: {
  label?: string;
  options: ReadonlyArray<readonly [T, string]>;
  selected: T;
  onSelect: (key: T) => void;
}) {
  return (
    <View style={styles.choices}>
      {label ? <Text style={styles.choicesLabel}>{label}</Text> : null}
      <View style={styles.actions}>
        {options.map(([key, name]) => {
          const active = key === selected;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onSelect(key)}
              style={[styles.choice, active && styles.choiceActive]}
            >
              <Text style={[styles.choiceText, active && styles.choiceTextActive]}>{name}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function PartnerNotice({ text, tone = 'info' }: { text: string; tone?: PartnerBadgeTone }) {
  const palette = BADGE_STYLES[tone];
  return (
    <View style={[styles.noticeBox, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <Text style={[styles.noticeText, { color: palette.text }]}>{text}</Text>
    </View>
  );
}

export function PartnerEmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ size: number; color: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={[styles.emptyCard, cardShadow]}>
      <View style={styles.emptyIcon}>
        <Icon size={24} color={PARTNER_THEME.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyDesc}>{description}</Text>
      {action ? <View style={styles.emptyAction}>{action}</View> : null}
    </View>
  );
}

export function PartnerPageControls({ page, totalPages, onPage }: {
  page: number; totalPages: number; onPage: (page: number) => void;
}) {
  if (totalPages < 2) return null;
  return (
    <View style={styles.pagination}>
      <PartnerActionButton title="Trang trước" variant="secondary" disabled={page === 0} onPress={() => onPage(page - 1)} />
      <Text style={styles.pageText}>Trang {page + 1} / {totalPages}</Text>
      <PartnerActionButton title="Trang sau" variant="secondary" disabled={page + 1 >= totalPages} onPress={() => onPage(page + 1)} />
    </View>
  );
}

export function PartnerLoadState({ loading, error, retry }: { loading: boolean; error?: string; retry: () => void }) {
  if (loading) {
    return (
      <View style={styles.loadingRow}>
        <ActivityIndicator size="small" color={PARTNER_THEME.primary} />
        <Text style={styles.loadingText}>Đang tải dữ liệu…</Text>
      </View>
    );
  }
  if (!error) return null;
  return (
    <View style={styles.errorBox}>
      <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
      <PartnerActionButton title="Thử lại" variant="secondary" onPress={retry} />
    </View>
  );
}

const family = TYPOGRAPHY.families;
const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: PARTNER_THEME.canvas },
  screen: { gap: 20, width: '100%', padding: 24, paddingBottom: 48, alignSelf: 'center', maxWidth: 1320 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 },
  headerText: { flex: 1, minWidth: 240, gap: 4 },
  headerAction: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  title: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 26, lineHeight: 34, letterSpacing: -0.3 },
  description: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 14, lineHeight: 20 },
  heading: { color: PARTNER_THEME.ink, fontFamily: family.semibold, fontSize: 16, lineHeight: 22 },
  body: { color: PARTNER_THEME.subtle, fontFamily: family.regular, fontSize: 14, lineHeight: 20 },
  card: { backgroundColor: PARTNER_THEME.surface, borderWidth: 1, borderColor: PARTNER_THEME.border, borderRadius: 16, gap: 14, padding: 20 },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  cardHeaderLeft: { flex: 1, minWidth: 200, gap: 4 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  statCard: { flexGrow: 1, flexBasis: 210, backgroundColor: PARTNER_THEME.surface, borderWidth: 1, borderColor: PARTNER_THEME.border, borderRadius: 16, padding: 18, gap: 10 },
  statTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  statIconWrap: { width: 38, height: 38, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  statLabel: { color: PARTNER_THEME.muted, fontFamily: family.medium, fontSize: 13 },
  statValue: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 24, lineHeight: 30, fontVariant: ['tabular-nums'] },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, alignSelf: 'flex-start' },
  badgeText: { fontFamily: family.semibold, fontSize: 12, lineHeight: 16 },
  btnBase: { minHeight: 40, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1 },
  btnPrimary: { backgroundColor: PARTNER_THEME.primary, borderColor: PARTNER_THEME.primary },
  btnSecondary: { backgroundColor: PARTNER_THEME.surface, borderColor: PARTNER_THEME.borderStrong },
  btnSoft: { backgroundColor: PARTNER_THEME.primarySoft, borderColor: PARTNER_THEME.primaryBorder },
  btnGhost: { backgroundColor: 'transparent', borderColor: 'transparent', paddingHorizontal: 10 },
  btnDisabled: { opacity: 0.45 },
  btnPressed: { opacity: 0.85 },
  btnTextBase: { fontFamily: family.semibold, fontSize: 13, lineHeight: 18 },
  btnTextPrimary: { color: '#FFFFFF' },
  btnTextSoft: { color: PARTNER_THEME.primary },
  btnTextSecondary: { color: PARTNER_THEME.ink },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  choices: { gap: 8 },
  choicesLabel: { color: PARTNER_THEME.subtle, fontFamily: family.semibold, fontSize: 13 },
  choice: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: PARTNER_THEME.border, backgroundColor: PARTNER_THEME.surface },
  choiceActive: { borderColor: PARTNER_THEME.primary, backgroundColor: PARTNER_THEME.primary },
  choiceText: { color: PARTNER_THEME.subtle, fontFamily: family.medium, fontSize: 13 },
  choiceTextActive: { color: '#FFFFFF', fontFamily: family.semibold },
  noticeBox: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, borderWidth: 1 },
  noticeText: { fontFamily: family.medium, fontSize: 13, lineHeight: 18 },
  emptyCard: { backgroundColor: PARTNER_THEME.surface, borderWidth: 1, borderColor: PARTNER_THEME.border, borderRadius: 16, padding: 32, alignItems: 'center', gap: 8 },
  emptyIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: PARTNER_THEME.primarySoft, borderWidth: 1, borderColor: PARTNER_THEME.primaryBorder, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { color: PARTNER_THEME.ink, fontFamily: family.semibold, fontSize: 16, textAlign: 'center' },
  emptyDesc: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 14, textAlign: 'center', maxWidth: 420 },
  emptyAction: { marginTop: 8 },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 12, paddingTop: 4 },
  pageText: { color: PARTNER_THEME.subtle, fontFamily: family.medium, fontSize: 13 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  loadingText: { color: PARTNER_THEME.muted, fontFamily: family.medium, fontSize: 14 },
  errorBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, padding: 14, borderRadius: 12, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA' },
  errorText: { color: COLORS.validation, fontFamily: family.medium, fontSize: 13, flex: 1 },
});
