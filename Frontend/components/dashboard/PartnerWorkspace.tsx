import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { COLORS, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import type { ApiPage } from '../../services/api';
import { LiveButton, LiveMessage } from '../live/LiveUi';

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

export function PartnerScreen({ title, description, children }: {
  title: string; description?: string; children: React.ReactNode;
}) {
  return <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
    <Text accessibilityRole="header" style={styles.title}>{title}</Text>
    {description && <Text style={styles.body}>{description}</Text>}
    {children}
  </ScrollView>;
}

export function PartnerPanel({ heading, subtitle, children }: {
  heading: string; subtitle?: string; children?: React.ReactNode;
}) {
  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.heading}>{heading}</Text>
    {subtitle && <Text style={styles.body}>{subtitle}</Text>}
    {children}
  </View>;
}

export function PartnerChoices<T extends string>({ label, options, selected, onSelect }: {
  label: string; options: ReadonlyArray<readonly [T, string]>; selected: T; onSelect: (key: T) => void;
}) {
  return <View style={styles.choices}>
    <Text style={styles.body}>{label}</Text>
    <View style={styles.actions}>
      {options.map(([key, name]) => <Pressable key={key} accessibilityRole="button"
        accessibilityState={{ selected: key === selected }} onPress={() => onSelect(key)}
        style={[styles.choice, key === selected && styles.selected]}>
        <Text style={[styles.body, key === selected && styles.selectedText]}>{name}</Text>
      </Pressable>)}
    </View>
  </View>;
}

export function PartnerPageControls({ page, totalPages, onPage }: {
  page: number; totalPages: number; onPage: (page: number) => void;
}) {
  if (totalPages < 2) return null;
  return <View style={styles.actions}>
    <LiveButton title="Trang trước" secondary disabled={page === 0} onPress={() => onPage(page - 1)} />
    <Text style={styles.body}>Trang {page + 1}/{totalPages}</Text>
    <LiveButton title="Trang sau" secondary disabled={page + 1 >= totalPages} onPress={() => onPage(page + 1)} />
  </View>;
}

export function PartnerLoadState({ loading, error, retry }: { loading: boolean; error?: string; retry: () => void }) {
  if (loading) return <LiveMessage loading text="Đang tải dữ liệu…" />;
  if (!error) return null;
  return <View><LiveMessage text={error} /><LiveButton title="Thử lại" secondary onPress={retry} /></View>;
}

const family = TYPOGRAPHY.families;
const styles = StyleSheet.create({
  screen: { gap: SPACING.md, width: '100%', padding: SPACING.lg, paddingBottom: SPACING.xxl, alignSelf: 'center', maxWidth: 1080 },
  title: { color: COLORS.dark, fontFamily: family.bold, fontSize: 27, lineHeight: 34 },
  heading: { color: COLORS.dark, fontFamily: family.semibold, fontSize: 18 },
  body: { color: COLORS.textSecondary, fontFamily: family.regular, fontSize: 15, lineHeight: 22 },
  card: { backgroundColor: COLORS.bgSurface, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 16, gap: SPACING.sm, padding: SPACING.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.sm },
  choices: { gap: SPACING.sm },
  choice: { minHeight: 44, justifyContent: 'center', paddingHorizontal: SPACING.md, borderRadius: 12, borderWidth: 1, borderColor: COLORS.borderControl, backgroundColor: COLORS.bgSurface },
  selected: { borderColor: COLORS.primary, backgroundColor: COLORS.bgSecondary },
  selectedText: { color: COLORS.primary, fontFamily: family.semibold },
});
