import { MotionScreen } from '../ui/MotionScreen';
import { useOverlayMotion } from '../ui/useOverlayMotion';
import { useRewards } from '../../state/AppState';
import { useAppNotice } from '../ui/AppNotice';
import React, { useState } from 'react';
import { Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { BedDouble, ChevronRight, CircleHelp, Coffee, Hotel, Sparkles, Star } from '../../constants/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { UserBottomNavigation } from '../ui/UserBottomNavigation';
import { Se121SharedAsset } from '../ui/Se121SharedAssets';
import { useScreenLayout } from '../ui/useScreenLayout';
import { COLORS, RADII, SHADOWS, SIZES, SPACING, TYPOGRAPHY } from '../../constants/tokens';

type Sheet = 'choice' | 'catalog' | 'dialog' | null;
type Reward = { id: 'breakfast' | 'upgrade' | 'spa'; title: string; description: string; points: string; accent: 'coral' | 'teal' | 'aqua'; asset: number; width: number; height: number; fallback: React.ReactElement };
type HistoryEntry = { id: string; title: string; detail: string; amount: string; kind: 'earned' | 'spent' | 'bonus' };
type RewardsDialog = { title: string; description: string; primary: string; kind: 'details' | 'earn-more' | 'claim'; reward?: Reward };

const REWARDS: Reward[] = [
  { id: 'breakfast', title: "Bữa sáng miễn phí", description: "Bữa sáng cho hai người tại chỗ ở áp dụng.", points: '5,000', accent: 'coral', asset: require('../../assets/figma/se121-parity/rewards/breakfast.svg'), width: 18, height: 18, fallback: <Coffee size={18} color={COLORS.accentOrange} /> },
  { id: 'upgrade', title: "Nâng hạng phòng", description: "Đổi sang hạng phòng cao hơn khi còn phòng phù hợp.", points: '12,000', accent: 'teal', asset: require('../../assets/figma/se121-parity/rewards/room-upgrade.svg'), width: 13, height: 17, fallback: <BedDouble size={17} color={COLORS.primaryActive} /> },
  { id: 'spa', title: "Ưu đãi spa 500.000 ₫", description: "Giảm 500.000 ₫ cho dịch vụ spa áp dụng.", points: '8,500', accent: 'aqua', asset: require('../../assets/figma/se121-parity/rewards/spa.svg'), width: 20, height: 20, fallback: <Sparkles size={20} color={COLORS.actionTeal} /> },
];
const HISTORY: HistoryEntry[] = [
  { id: 'grand-budapest', title: "Lưu trú tại The Grand Budapest", detail: '24/10/2023 · Đã tích', amount: '+2,500', kind: 'earned' },
  { id: 'room-upgrade', title: "Đã đổi nâng hạng phòng", detail: '15/10/2023 · Đã dùng', amount: '-12,000', kind: 'spent' },
  { id: 'anniversary', title: 'Điểm tặng ngày kỷ niệm', detail: '01/09/2023 · Đã tích', amount: '+1,000', kind: 'bonus' },
  { id: 'oceanview', title: "Lưu trú tại Oceanview Resort", detail: '12/08/2023 · Đã tích', amount: '+4,200', kind: 'earned' },
];

function RewardsSheet({ visible, onClose, title, children, height }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode; height?: number }) {
  const insets = useSafeAreaInsets();
  const motion = useOverlayMotion(visible, { distance: height || 268 });
  return <Modal visible={motion.presented} transparent animationType="none" onRequestClose={onClose}><View style={[styles.sheetRoot, { paddingTop: insets.top + 12 }]}><Animated.View style={[StyleSheet.absoluteFill, motion.backdropStyle]}><Pressable style={styles.sheetBackdrop} onPress={onClose} accessibilityLabel="Đóng bảng" accessibilityRole="button" /></Animated.View><Animated.View style={[styles.sheetFrame, motion.panelStyle]}><ScrollView contentContainerStyle={[styles.sheetCard, { paddingBottom: Math.max(24, insets.bottom) }, height ? { minHeight: height } : undefined]}><Text style={styles.sheetTitle}>{title}</Text>{children}</ScrollView></Animated.View></View></Modal>;
}

export function RewardsExperience() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, gutter, compact } = useScreenLayout();
  const [sheet, setSheet] = useState<Sheet>(null);
  const { points, spends, spendPoints } = useRewards();
  const history: HistoryEntry[] = [...spends.map((entry) => ({ id: entry.id, title: entry.title, detail: "Phiên này · Đã sử dụng", amount: `-${entry.points.toLocaleString('vi-VN')}`, kind: 'spent' as const })), ...HISTORY];
  const [dialog, setDialog] = useState<RewardsDialog>({ title: "Về điểm thưởng StayFinder", description: "Bạn tích điểm sau chuyến đi hoàn thành và dùng điểm để đổi ưu đãi trong danh mục.", primary: "Đã hiểu", kind: 'details' });
  const notify = useAppNotice();
  const dialogMotion = useOverlayMotion(sheet === 'dialog', { kind: 'dialog' });
  const cardWidth = Math.min(440, Math.max(240, Math.min(width, 600) - gutter * 2));
  const openDialog = (nextDialog: RewardsDialog) => { setDialog(nextDialog); setSheet('dialog'); };
  const openClaim = (reward: Reward) => {
    const cost = Number(reward.points.replace(',', ''));
    openDialog(points < cost
      ? { title: "Chưa đủ điểm", description: "Tích thêm điểm từ chuyến đi đã hoàn thành để đổi ưu đãi này.", primary: "Đã hiểu", kind: 'details' }
      : { title: "Đổi ưu đãi?", description: `Dùng ${cost.toLocaleString('vi-VN')} điểm để đổi ưu đãi này?`, primary: "Xác nhận đổi", kind: 'claim', reward });
  };
  const confirmDialog = () => {
    setSheet(null);
    if (dialog.kind === 'earn-more') { router.dismissTo('/'); return; }
    if (dialog.kind !== 'claim' || !dialog.reward) return;
    const cost = Number(dialog.reward.points.replace(',', ''));
    if (points < cost) return;
    spendPoints({
      id: `claimed-${dialog.reward!.id}-${Date.now()}`,
      title: `Đã đổi ${dialog.reward!.title}`,
      points: cost,
    });
    notify("Đã đổi ưu đãi");
  };

  return <MotionScreen style={[styles.screen, { paddingTop: insets.top }]}>
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]} showsVerticalScrollIndicator={false}>
      <View style={styles.headingRow}><View style={styles.headingCopy}><Text style={styles.title}>Điểm thưởng</Text><Text style={styles.subtitle}>Xem số điểm và các ưu đãi có thể đổi.</Text></View><Pressable style={styles.helpButton} onPress={() => openDialog({ title: "Về điểm thưởng StayFinder", description: "Bạn tích điểm sau chuyến đi hoàn thành và dùng điểm để đổi ưu đãi trong danh mục.", primary: "Đã hiểu", kind: 'details' })} accessibilityRole="button" accessibilityLabel="Tìm hiểu về điểm thưởng"><Se121SharedAsset source={require('../../assets/figma/se121-parity/rewards/help.svg')} width={20} nativeFallback={<CircleHelp size={20} color={COLORS.primary} />} /></Pressable></View>
      <View style={styles.balanceCard}><View style={styles.balanceInfo}><View style={styles.balanceLabel}><Se121SharedAsset source={require('../../assets/figma/se121-parity/rewards/points-star.svg')} width={11.667} height={11.667} nativeFallback={<Star size={12} color={COLORS.onPrimary} fill={COLORS.bgWhite} />} /><Text style={styles.balanceLabelText}>Điểm hiện có</Text></View><Text style={styles.balance}>{points.toLocaleString('vi-VN')}</Text><Text style={styles.balanceHint}>Bản thử nghiệm: 1 điểm = 100 ₫</Text></View><View style={[styles.balanceActions, compact && styles.stackActions]}><Pressable style={styles.redeemButton} onPress={() => setSheet('choice')} accessibilityRole="button" accessibilityLabel="Đổi ưu đãi"><Text style={styles.redeemText}>Đổi điểm</Text></Pressable><Pressable style={styles.earnButton} onPress={() => openDialog({ title: "Tích thêm điểm", description: "Tích điểm sau chuyến đi hoàn thành để đổi ưu đãi cho lần đặt phòng tiếp theo.", primary: "Tìm chỗ ở", kind: 'earn-more' })} accessibilityRole="button" accessibilityLabel="Cách tích thêm điểm"><Text style={styles.earnText}>Tích thêm điểm</Text></Pressable></View></View>
      <View style={styles.rewardsSection}><View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Ưu đãi có thể đổi</Text><Pressable onPress={() => setSheet('catalog')} accessibilityRole="button" accessibilityLabel="Xem tất cả ưu đãi" hitSlop={10}><Text style={styles.viewAll}>Xem tất cả</Text></Pressable></View><ScrollView horizontal style={[styles.carousel, { marginHorizontal: -gutter }]} contentContainerStyle={[styles.rewardsCarousel, { paddingHorizontal: gutter }]} showsHorizontalScrollIndicator={false} accessibilityLabel="Danh sách ưu đãi">{REWARDS.map((reward) => <View key={reward.id} style={[styles.rewardCard, { width: cardWidth }]}><Text style={styles.rewardTitle}>{reward.title}</Text><Text style={styles.rewardDescription}>{reward.description}</Text><View style={styles.rewardFooter}><Text style={styles.rewardPoints}>{reward.points.replace(/,/g, '.')} điểm</Text><Pressable onPress={() => openClaim(reward)} accessibilityRole="button" accessibilityLabel={`Đổi ${reward.title}`} hitSlop={10} style={styles.claimButton}><Text style={styles.claimText}>Đổi ưu đãi</Text><Se121SharedAsset source={require('../../assets/figma/se121-parity/rewards/arrow-right.svg')} width={9.333} nativeFallback={<ChevronRight size={12} color={COLORS.primary} />} /></Pressable></View></View>)}</ScrollView></View>
      <View style={styles.historySection}><Text style={styles.historyTitle}>Lịch sử điểm</Text><View style={styles.historyCard}>{history.map((item, index) => <View key={item.id} style={[styles.historyRow, compact && styles.stackHistory, index < history.length - 1 && styles.historyBorder]}><View style={[styles.historyIconWrap, item.kind === 'spent' && styles.historyIconSpent]}>{item.kind === 'spent' ? <Se121SharedAsset source={require('../../assets/figma/se121-parity/rewards/reward-spent.svg')} width={20} height={19} nativeFallback={<BedDouble size={20} color={COLORS.errorDark} />} /> : item.kind === 'bonus' ? <Se121SharedAsset source={require('../../assets/figma/se121-parity/rewards/anniversary.svg')} width={20} height={19} nativeFallback={<Star size={20} color={COLORS.primary} />} /> : <Se121SharedAsset source={require('../../assets/figma/se121-parity/rewards/stay-earned.svg')} width={22} height={15} nativeFallback={<Hotel size={22} color={COLORS.primary} />} />}</View><View style={styles.historyCopy}><Text style={styles.historyName} numberOfLines={2}>{item.title}</Text><Text style={styles.historyDetail}>{item.detail}</Text></View><Text style={[styles.historyAmount, compact && styles.stackAmount, item.kind === 'spent' && styles.historyAmountSpent]}>{item.amount.replace(/,/g, '.')}</Text></View>)}</View><Pressable style={styles.loadMoreButton} onPress={() => openDialog({ title: "Lịch sử điểm thưởng", description: 'Lịch sử hiển thị các lần tích và sử dụng điểm. Điểm được cộng sau chuyến đi hoàn thành.', primary: "Đã hiểu", kind: 'details' })} accessibilityRole="button" accessibilityLabel="Xem thông tin lịch sử điểm"><Text style={styles.loadMoreText}>Về lịch sử điểm</Text></Pressable></View>
    </ScrollView>
    <UserBottomNavigation active="Profile" />
    <RewardsSheet visible={sheet === 'choice'} onClose={() => setSheet(null)} title="Ưu đãi có thể đổi" height={268}>
      {REWARDS.map((reward, index) => <Pressable key={reward.id} style={[styles.catalogRow, index === 2 && styles.lastSheetRow]} onPress={() => openClaim(reward)} accessibilityRole="button" accessibilityLabel={`Đổi ${reward.title}`}><Text style={styles.choiceTitle}>{reward.title} · {reward.points.replace(/,/g, '.')} điểm</Text></Pressable>)}
    </RewardsSheet>
    <RewardsSheet visible={sheet === 'catalog'} onClose={() => setSheet(null)} title="Ưu đãi có thể đổi" height={268}>
      {REWARDS.map((reward, index) => <Pressable key={reward.id} style={[styles.catalogRow, index === REWARDS.length - 1 && styles.lastSheetRow]} onPress={() => openClaim(reward)} accessibilityRole="button" accessibilityLabel={`Chọn ${reward.title}`}><Text style={styles.catalogTitle}>{reward.title}</Text><Text style={styles.catalogPoints}>{reward.points.replace(/,/g, '.')} điểm</Text></Pressable>)}
    </RewardsSheet>
    <Modal visible={dialogMotion.presented} transparent animationType="none" onRequestClose={() => setSheet(null)}><View style={[styles.dialogRoot, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}><Animated.View style={[StyleSheet.absoluteFill, dialogMotion.backdropStyle]}><Pressable style={[StyleSheet.absoluteFill, styles.dialogScrim]} onPress={() => setSheet(null)} accessibilityLabel="Đóng hộp thoại" accessibilityRole="button" /></Animated.View><Animated.View pointerEvents={sheet === 'dialog' ? 'auto' : 'none'} style={[styles.dialogFrame, dialogMotion.panelStyle]}><ScrollView contentContainerStyle={styles.dialogCard}><Text style={styles.dialogTitle}>{dialog.title}</Text><Text style={styles.dialogDescription}>{dialog.description}</Text><Pressable style={styles.dialogConfirm} onPress={confirmDialog} accessibilityRole="button"><Text style={styles.dialogConfirmText}>{dialog.primary}</Text></Pressable><Pressable style={styles.dialogCancel} onPress={() => setSheet(null)} accessibilityRole="button"><Text style={styles.dialogCancelText}>Đóng</Text></Pressable></ScrollView></Animated.View></View></Modal>
  </MotionScreen>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bgMain },
  scroll: { flex: 1 },
  content: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.xxl, paddingBottom: SPACING.xxl },
  headingRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
  headingCopy: { flex: 1, minWidth: 0 },
  title: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.bold, fontSize: 24, lineHeight: 34 },
  subtitle: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 16, lineHeight: 24, marginTop: 4 },
  helpButton: { width: 48, height: 48, borderRadius: RADII.md, backgroundColor: COLORS.bgSurface, alignItems: 'center', justifyContent: 'center' },
  balanceCard: { marginTop: 24, padding: 20, borderRadius: RADII.md, backgroundColor: COLORS.primaryActive },
  balanceInfo: { gap: SPACING.xs },
  balanceLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  balanceLabelText: { flexShrink: 1, color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  balance: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 24, lineHeight: 34 },
  balanceHint: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 16, lineHeight: 24, opacity: 0.8 },
  stackActions: { flexDirection: 'column' },
  stackHistory: { flexWrap: 'wrap', rowGap: 12 },
  stackAmount: { width: '100%', maxWidth: '100%', textAlign: 'left' },
  balanceActions: { flexDirection: 'row', gap: SPACING.md, marginTop: SPACING.md },
  redeemButton: { flexGrow: 1, flexShrink: 1, minWidth: 0, minHeight: 48, paddingHorizontal: 8, paddingVertical: 10, borderRadius: RADII.md, backgroundColor: COLORS.bgSurface, alignItems: 'center', justifyContent: 'center' },
  redeemText: { color: COLORS.primaryActive, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  earnButton: { flexGrow: 1, flexShrink: 1, minWidth: 0, minHeight: 48, paddingHorizontal: 8, paddingVertical: 10, borderRadius: RADII.md, backgroundColor: 'transparent', borderWidth: 1, borderColor: COLORS.onPrimary, alignItems: 'center', justifyContent: 'center' },
  earnText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  rewardsSection: { marginTop: SPACING.xxl, gap: SPACING.xxl },
  sectionHeading: { flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { flexShrink: 1, color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  viewAll: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  carousel: { marginHorizontal: -SPACING.xl },
  rewardsCarousel: { paddingHorizontal: SPACING.xl, gap: SPACING.lg, paddingBottom: SPACING.lg },
  rewardCard: { padding: 16, borderRadius: RADII.md, borderWidth: 1, borderColor: COLORS.borderLight, backgroundColor: COLORS.bgSurface },
  rewardTitle: { width: '100%', color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  rewardDescription: { width: '100%', maxWidth: 316, minHeight: 48, marginTop: 4, color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  rewardFooter: { paddingTop: 8, marginTop: 'auto', flexWrap: 'wrap', gap: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rewardPoints: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, lineHeight: 24 },
  claimButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingVertical: SPACING.xs },
  claimText: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  historySection: { marginTop: SPACING.xxl, gap: SPACING.xxl },
  historyTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  historyCard: { borderTopWidth: 1, borderColor: COLORS.borderLight },
  historyRow: { minHeight: 72, paddingHorizontal: 0, paddingVertical: SPACING.lg, flexDirection: 'row', alignItems: 'center' },
  historyBorder: { borderBottomWidth: 1, borderBottomColor: 'rgba(189, 201, 197, 0.3)' },
  historyIconWrap: { width: 48, height: 48, marginRight: SPACING.lg, borderRadius: RADII.full, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.primaryContainer },
  historyIconSpent: { backgroundColor: 'rgba(172, 51, 35, 0.1)' },
  historyCopy: { flexGrow: 1, flexShrink: 1, flexBasis: 120, minWidth: 0, paddingRight: SPACING.lg },
  historyName: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  historyDetail: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  historyAmount: { flexShrink: 1, maxWidth: '40%', textAlign: 'right', color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, lineHeight: 24 },
  historyAmountSpent: { color: COLORS.accentRed },
  loadMoreButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: RADII.full },
  loadMoreText: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  catalogRow: { minHeight: 52, paddingVertical: 12, paddingHorizontal: 16, marginBottom: 12, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 14, backgroundColor: COLORS.bgSurface, flexDirection: 'row', alignItems: 'center', gap: 8 },
  lastSheetRow: { marginBottom: 0 },
  choiceTitle: { flex: 1, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  catalogTitle: { flex: 1, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.medium, fontSize: 14, lineHeight: 20 },
  catalogPoints: { flexShrink: 1, maxWidth: '45%', textAlign: 'right', color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  sheetBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheetFrame: { width: '100%', maxWidth: 600, maxHeight: '100%', alignSelf: 'center' },
  sheetCard: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 24, borderTopLeftRadius: RADII.promo, borderTopRightRadius: RADII.promo, backgroundColor: COLORS.bgSurface, ...Platform.select({ web: { boxShadow: '0px -7px 26px rgba(5,41,33,0.08)' }, default: { shadowColor: COLORS.textSecondary, shadowOffset: { width: 0, height: -7 }, shadowOpacity: 0.08, shadowRadius: 13, elevation: 14 } }) },
  sheetTitle: { marginBottom: 12, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  dialogRoot: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 24 },
  dialogScrim: { backgroundColor: 'rgba(0,0,0,0.6)' },
  dialogFrame: { width: '100%', maxWidth: 420, maxHeight: '90%', borderRadius: 24, overflow: 'hidden' },
  dialogCard: { minHeight: 235, padding: 24, gap: 16, borderRadius: 24, backgroundColor: COLORS.bgSurface, alignItems: 'center' },
  dialogTitle: { width: '100%', color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, textAlign: 'center' },
  dialogDescription: { width: '100%', color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  dialogConfirm: { width: '100%', minHeight: 48, paddingVertical: 12, borderRadius: 24, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' },
  dialogConfirmText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
  dialogCancel: { width: '100%', minHeight: 48, paddingVertical: 10, alignItems: 'center', justifyContent: 'center' },
  dialogCancelText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
});
