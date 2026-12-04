import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { AppText as Text } from './AppText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSegments } from 'expo-router';
import { Bell, CheckCircle2, ShieldAlert, X } from '../../constants/icons';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import { apiEnabled } from '../../services/api';
import { useLiveState } from '../../state/LiveState';
import { createNoticeStore } from './noticeStore';

const NoticeContext = createContext<ReturnType<typeof createNoticeStore> | null>(null);
function useNotices() {
  const store = useContext(NoticeContext);
  if (!store) throw new Error('AppNoticeProvider is required.');
  return store;
}
export const useAppNotice = () => useNotices().notify;

function Toast() {
  const store = useNotices();
  const { toast } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const { top } = useSafeAreaInsets();
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => store.dismiss(toast.id), 4500);
    return () => clearTimeout(timer);
  }, [store, toast]);
  if (!toast) return null;
  const isError = toast.kind === 'error';
  const tone = isError ? COLORS.validation : COLORS.onPrimary;
  return <View pointerEvents="box-none" style={[styles.overlay, { top: top + SPACING.sm }]}>
    <View style={[styles.toast, isError && styles.toastError]}>
      {isError ? <ShieldAlert size={19} color={tone} /> : toast.kind === 'success' ? <CheckCircle2 size={19} color={tone} /> : <Bell size={19} color={tone} />}
      <Text accessibilityLiveRegion={isError ? 'assertive' : 'polite'} role={isError ? 'alert' : 'status'} style={[styles.toastText, isError && styles.toastTextError]}>{toast.message}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Đóng thông báo" onPress={() => store.dismiss(toast.id)} style={styles.close}>
        <X size={18} color={tone} />
      </Pressable>
    </View>
  </View>;
}

export function noticeScope(liveMode: boolean, userId: string | undefined, segment: string | undefined) {
  if (liveMode) return userId ?? 'guest';
  return segment === 'admin' || segment === 'partner' ? segment : 'customer';
}

function ScopedNotices({ scope, children }: { scope: string; children: ReactNode }) {
  const store = useMemo(createNoticeStore, [scope]);
  return <NoticeContext.Provider value={store}><View style={styles.frame}>{children}<Toast /></View></NoticeContext.Provider>;
}
function AccountNotices({ children }: { children: ReactNode }) {
  const { user } = useLiveState();
  return <ScopedNotices scope={noticeScope(true, user?.id, undefined)}>{children}</ScopedNotices>;
}
export function AppNoticeProvider({ children }: { children: ReactNode }) {
  const [segment] = useSegments();
  if (apiEnabled) return <AccountNotices>{children}</AccountNotices>;
  return <ScopedNotices scope={noticeScope(false, undefined, segment)}>{children}</ScopedNotices>;
}

export function NoticeHistory({ onClose }: { onClose: () => void }) {
  const store = useNotices();
  const { recent } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return <View style={styles.history}>
    <View style={styles.heading}>
      <Bell size={18} color={COLORS.primary} /><Text accessibilityRole="header" style={styles.title}>Thông báo</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Đóng thông báo" onPress={onClose} style={styles.close}>
        <X size={18} color={COLORS.primary} />
      </Pressable>
    </View>
    {recent.length ? recent.map((notice) => <Text key={notice.id} style={[styles.entry, notice.kind === 'error' && styles.entryError]}>{notice.message}</Text>)
      : <Text style={styles.empty}>Chưa có thông báo.</Text>}
  </View>;
}

const styles = StyleSheet.create({
  frame: { flex: 1 },
  overlay: { position: 'absolute', left: SPACING.lg, right: SPACING.lg, alignItems: 'center', zIndex: 5 },
  toast: {
    flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingLeft: SPACING.lg, borderRadius: RADII.lg,
    backgroundColor: COLORS.primary, borderWidth: 1, borderColor: COLORS.borderDark, maxWidth: 460,
    ...Platform.select<ViewStyle>({
      web: { boxShadow: '0px 6px 20px rgba(17, 24, 39, 0.16)' },
      default: { shadowColor: COLORS.overlayBlack, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.18, shadowRadius: 8, elevation: 4 },
    }),
  },
  toastError: { backgroundColor: COLORS.errorBg, borderColor: COLORS.validation },
  toastText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 14, lineHeight: 20, flexShrink: 1, paddingVertical: SPACING.sm },
  toastTextError: { color: COLORS.validation },
  close: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  history: { marginHorizontal: SPACING.xl, marginBottom: SPACING.lg, paddingHorizontal: SPACING.lg, paddingBottom: SPACING.md,
    backgroundColor: COLORS.bgSurface, borderColor: COLORS.borderLight, borderWidth: 1, borderRadius: RADII.lg },
  heading: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  title: { flex: 1, color: COLORS.textPrimary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 16 },
  entry: { borderTopWidth: 1, borderColor: COLORS.borderLight, paddingVertical: SPACING.sm, color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular },
  entryError: { color: COLORS.validation },
  empty: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.regular },
});
