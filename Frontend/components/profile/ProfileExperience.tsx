import { MotionScreen } from '../ui/MotionScreen';
import { useAppNotice } from '../ui/AppNotice';
import { useRewards } from '../../state/AppState';
import { OVERLAY_MOTION, useOverlayMotion } from '../ui/useOverlayMotion';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, View, ViewStyle } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { useScreenLayout } from '../ui/useScreenLayout';
import { router } from 'expo-router';
import { ArrowLeft, Building2, CalendarDays, ChevronDown, ChevronRight, CircleHelp, Globe2, Heart, LogOut, Settings, ShieldCheck, Star, Wallet } from '../../constants/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Se121SharedAsset } from '../ui/Se121SharedAssets';
import { utf8ByteLength, validatePasswordBytes } from '../../utils/frontendState';
import { COLORS, RADII, SIZES, SPACING, TYPOGRAPHY } from '../../constants/tokens';

import type { ApiUser } from '../../services/api';

type AccountActions = {
  user: ApiUser;
  updateProfile: (data: { fullName: string; phone: string }) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
};

type Dialog = 'edit' | 'settings' | 'password' | 'report' | 'category' | 'language' | 'logout' | null;
const CATEGORIES = ['Đặt phòng', 'Thanh toán', 'Tài khoản', 'Điểm thưởng', 'Khác'];
const PROFILE_ASSETS = {
  back: require('../../assets/figma/se121-parity/profile/profile-back.svg'),
  avatar: require('../../assets/figma/se121-parity/profile/alex-johnson.jpeg'),
  rewardStar: require('../../assets/figma/se121-parity/profile/reward-star.svg'),
  walletArrow: require('../../assets/figma/se121-parity/profile/wallet-arrow.svg'),
  bookings: require('../../assets/figma/se121-parity/profile/menu-bookings.svg'),
  chevron: require('../../assets/figma/se121-parity/profile/menu-chevron.svg'),
  wishlist: require('../../assets/figma/se121-parity/profile/menu-wishlist.svg'),
  wallet: require('../../assets/figma/se121-parity/profile/menu-wallet.svg'),
  language: require('../../assets/figma/se121-parity/profile/menu-language.svg'),
  languageChevron: require('../../assets/figma/se121-parity/profile/language-chevron-exact.png'),
  settings: require('../../assets/figma/se121-parity/profile/settings-exact.png'),
  report: require('../../assets/figma/se121-parity/profile/report-exact.png'),
  settingsOn: require('../../assets/figma/se121-parity/profile/settings-on.svg'),
  settingsChevron: require('../../assets/figma/se121-parity/profile/settings-chevron.svg'),
  logout: require('../../assets/figma/se121-parity/profile/logout.svg'),
} as const;

function MenuRow({ title, icon: Icon, asset, onPress, value }: { title: string; icon: typeof Heart; asset: number; onPress: () => void; value?: string }) {
  return <Pressable style={styles.menuRow} onPress={onPress} accessibilityRole="button" accessibilityLabel={value ? `${title}, ${value}` : title}><Se121SharedAsset source={asset} width={36} nativeFallback={<View style={styles.menuIcon}><Icon size={22} color={COLORS.primary} /></View>} /><Text style={styles.menuText}>{title}</Text>{value ? <Text style={styles.menuValue}>{value}</Text> : null}<Se121SharedAsset source={value ? PROFILE_ASSETS.languageChevron : PROFILE_ASSETS.chevron} width={7.4} height={12} nativeFallback={<ChevronRight size={20} color={COLORS.inkSubtle} />} /></Pressable>;
}

function ProfileSheet({ visible, title, children, height, titleGap = 16, category = false }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode; height?: number; titleGap?: number; category?: boolean }) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return <View style={[styles.sheetCard, category && styles.categorySheetCard, { paddingBottom: Math.max(24, insets.bottom) }, height ? { minHeight: height } : undefined]}><Text accessibilityRole="header" style={[styles.sheetTitle, { marginBottom: titleGap }]}>{title}</Text>{children}</View>;
}

function LogoutDialog({ visible, onClose, confirm, busy, error }: { visible: boolean; onClose: () => void; confirm: () => void; busy: boolean; error: string }) {
  if (!visible) return null;
  return <View style={styles.contextCard}><Text accessibilityRole="header" style={styles.contextTitle}>Đăng xuất?</Text><Text style={styles.contextDescription}>Bạn có thể đăng nhập lại để xem đơn đặt phòng, điểm thưởng và chỗ ở đã lưu.</Text>{!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}<Pressable disabled={busy} accessibilityState={{ disabled: busy }} style={styles.contextConfirm} onPress={confirm} accessibilityRole="button" accessibilityLabel="Đăng xuất"><Text style={styles.contextConfirmText}>Đăng xuất</Text></Pressable><Pressable style={styles.cancelButton} onPress={onClose} accessibilityRole="button"><Text style={styles.cancelText}>Đóng</Text></Pressable></View>;
}

export function ProfileExperience() {
  const { points } = useRewards();
  return <ProfilePanel points={points} />;
}

export function ProfilePanel({ points, account, children, feedback }: {
  points: number | null; account?: AccountActions; children?: React.ReactNode; feedback?: React.ReactNode;
}) {
  const { insets, gutter, compact } = useScreenLayout();
  const [demoName, setName] = useState('Alex Johnson');
  const [demoEmail, setEmail] = useState('alex.johnson@example.com');
  const name = account ? account.user.fullName : demoName;
  const email = account ? account.user.email : demoEmail;
  const [draftPhone, setDraftPhone] = useState('');
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [draftName, setDraftName] = useState(name);
  const [draftEmail, setDraftEmail] = useState(email);
  const [notifications, setNotifications] = useState(true);
  const [draftNotifications, setDraftNotifications] = useState(true);
  const [language, setLanguage] = useState('Tiếng Việt');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [displayDialog, setDisplayDialog] = useState<Dialog>(null);
  const [overlayVisible, setOverlayVisible] = useState(false);
  const isSheet = displayDialog === 'settings' || displayDialog === 'language' || displayDialog === 'category';
  const motion = useOverlayMotion(overlayVisible, { kind: isSheet ? 'sheet' : 'dialog', distance: displayDialog === 'language' ? 268 : 400 });
  useEffect(() => {
    if (!dialog) { setOverlayVisible(false); return; }
    if (!displayDialog || displayDialog === dialog || !motion.presented) {
      setDisplayDialog(dialog); setOverlayVisible(true); return;
    }
    setOverlayVisible(false);
    const timer = setTimeout(() => { setDisplayDialog(dialog); setOverlayVisible(true); }, motion.reduced ? 0 : OVERLAY_MOTION.exit);
    return () => clearTimeout(timer);
  }, [dialog, displayDialog, motion.presented, motion.reduced]);
  const [category, setCategory] = useState('Đặt phòng');
  const [description, setDescription] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [notice, setNotice] = useState('');
  const notify = useAppNotice();
  const [error, setError] = useState('');
  const closeDialog = () => { if (pending.current) return;  setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setError(''); setDialog(null); };
  const openEdit = () => { setDraftName(name); setDraftEmail(email); setDraftPhone(account?.user.phone ?? ''); setError(''); setDialog('edit'); };
  const openPassword = () => { setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setError(''); setDialog('password'); };
  const perform = async (operation: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError('');
    try { await operation(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Không thể cập nhật tài khoản. Vui lòng thử lại."); }
    finally { pending.current = false; setBusy(false); }
  };
  const saveProfile = () => {
    if (!draftName.trim()) { setError("Nhập họ và tên của bạn."); return; }
    if (account) {
      if (!/^[+0-9 ()-]{0,30}$/.test(draftPhone.trim())) { setError("Nhập số điện thoại hợp lệ."); return; }
      void perform(async () => {
        await account.updateProfile({ fullName: draftName.trim(), phone: draftPhone.trim() });
        setNotice(''); notify("Đã cập nhật hồ sơ."); setDialog(null);
      });
    } else {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draftEmail.trim())) { setError("Nhập địa chỉ email hợp lệ."); return; }
      setName(draftName.trim()); setEmail(draftEmail.trim()); setNotice(''); notify("Đã cập nhật hồ sơ trong phiên thử nghiệm."); setDialog(null);
    }
  };
  const savePassword = () => {
    if (!currentPassword) { setError("Vui lòng nhập mật khẩu hiện tại."); return; }
    if (utf8ByteLength(currentPassword) > 72) { setError("Mật khẩu hiện tại vượt quá giới hạn 72 byte UTF-8."); return; }
    const pwErr = validatePasswordBytes(newPassword, 8);
    if (pwErr) { setError(pwErr); return; }
    if (newPassword !== confirmPassword) { setError("Xác nhận mật khẩu mới không khớp."); return; }
    if (!account) { setNotice("Mật khẩu không thay đổi trong bản thử nghiệm."); closeDialog(); return; }
    void perform(async () => {
      await account.changePassword(currentPassword, newPassword);
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setDialog(null);
      notify("Đã đổi mật khẩu. Vui lòng đăng nhập lại bằng mật khẩu mới.");
      router.replace('/auth/demo?mode=login');
    });
  };
  const logOut = () => {
    if (!account) { closeDialog(); router.push('/auth/demo?mode=signed-out'); return; }
    void perform(async () => {
      await account.logout();
      setDialog(null); router.replace('/auth/demo?mode=signed-out');
    });
  };
  const submitReport = () => {
    if (!description.trim()) { setError("Vui lòng mô tả vấn đề trước khi gửi."); return; }
    setNotice("Bản thử nghiệm: chưa gửi báo cáo."); setDialog(null); setCategory('Đặt phòng'); setDescription('');
  };

  return <MotionScreen style={[styles.screen, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
    <View style={styles.header}><Pressable style={styles.back} onPress={() => router.replace('/')} accessibilityLabel="Về trang chủ" accessibilityRole="button"><Se121SharedAsset source={PROFILE_ASSETS.back} width={16} nativeFallback={<ArrowLeft size={16} color={COLORS.primary} />} /></Pressable><Text style={styles.brand}>StayFinder</Text><View style={styles.back} /></View>
    <ScrollView contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]} showsVerticalScrollIndicator={false}>
      <View style={[styles.profileCard, compact && styles.profileStack]}><View style={styles.avatarShadow}>{account && !account.user.avatarUrl ? <View style={[styles.avatar, styles.initialAvatar]}><Text style={styles.initialText}>{name.trim().slice(0, 1).toLocaleUpperCase() || '·'}</Text></View>
        : <Image source={account ? { uri: account.user.avatarUrl! } : PROFILE_ASSETS.avatar} style={styles.avatar} />}</View><View style={styles.profileInfo}><Text style={styles.name}>{name}</Text><Text style={styles.email}>{email}</Text><Pressable style={styles.editButton} onPress={openEdit} accessibilityRole="button" accessibilityLabel="Chỉnh sửa hồ sơ"><Text style={styles.editText}>Chỉnh sửa hồ sơ</Text></Pressable></View></View>
      {account && <View style={styles.identityDetails}><Text style={styles.identityMeta}>{{ CUSTOMER: 'Khách hàng', PARTNER: 'Đối tác', ADMIN: 'Quản trị viên' }[account.user.role] ?? account.user.role}</Text>{!!account.user.phone && <Text style={styles.email}>{account.user.phone}</Text>}</View>}
      {feedback}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <Pressable style={styles.rewardCard} onPress={() => router.push('/rewards')} accessibilityLabel="Xem điểm thưởng" accessibilityRole="button"><View style={styles.rewardTop}><Text style={styles.rewardLabel}>Điểm thưởng StayFinder</Text><Se121SharedAsset source={PROFILE_ASSETS.rewardStar} width={20} nativeFallback={<Star size={20} color={COLORS.primaryLight} />} /></View>{points !== null && <View style={styles.pointsLine}><Text style={styles.points}>{points.toLocaleString('vi-VN')}</Text><Text style={styles.pointsUnit}>điểm</Text></View>}<View style={styles.walletButton}><Text style={styles.walletText}>Xem điểm thưởng</Text><Se121SharedAsset source={PROFILE_ASSETS.walletArrow} width={9.33333} nativeFallback={<ChevronRight size={9.33333} color={COLORS.primaryActive} />} /></View></Pressable>
      <View style={styles.menuCard}>
        <MenuRow title="Đơn đặt phòng" icon={CalendarDays} asset={PROFILE_ASSETS.bookings} onPress={() => router.push('/(tabs)/bookings')} />
        <MenuRow title="Yêu thích" icon={Heart} asset={PROFILE_ASSETS.wishlist} onPress={() => router.push('/(tabs)/wishlist')} />
        <MenuRow title="Điểm thưởng" icon={Wallet} asset={PROFILE_ASSETS.wallet} onPress={() => router.push('/rewards')} />
        {!account && __DEV__ && <><MenuRow title="Ngôn ngữ" icon={Globe2} asset={PROFILE_ASSETS.language} value={language} onPress={() => setDialog('language')} />
        <MenuRow title="Cài đặt" icon={Settings} asset={PROFILE_ASSETS.settings} onPress={() => { setDraftNotifications(notifications); setDialog('settings'); }} />
        <MenuRow title="Báo lỗi" icon={CircleHelp} asset={PROFILE_ASSETS.report} onPress={() => { setCategory('Đặt phòng'); setDescription(''); setError(''); setDialog('report'); }} />
        </>}
        {account && <MenuRow title="Đổi mật khẩu" icon={ShieldCheck} asset={PROFILE_ASSETS.settings} onPress={openPassword} />}
      </View>
      {(!account || account.user.role === 'ADMIN' || account.user.role === 'PARTNER') && <View style={styles.menuCard}>
        {(!account || account.user.role === 'PARTNER') && <Pressable style={styles.menuRow} onPress={() => router.push('/partner')} accessibilityRole="button" accessibilityLabel={account ? "Trang đối tác" : "Trang đối tác thử nghiệm"}>
          <View style={styles.menuIcon}><Building2 size={20} color={COLORS.primary} /></View>
          <Text style={styles.menuText}>{account ? "Trang đối tác" : "Trang đối tác (thử nghiệm)"}</Text>
          <ChevronRight size={20} color={COLORS.inkSubtle} />
        </Pressable>}
        {(!account || account.user.role === 'ADMIN') && <Pressable style={styles.menuRow} onPress={() => router.push('/admin')} accessibilityRole="button" accessibilityLabel={account ? "Trang quản trị" : "Trang quản trị thử nghiệm"}>
          <View style={styles.menuIcon}><ShieldCheck size={20} color={COLORS.primary} /></View>
          <Text style={styles.menuText}>{account ? "Trang quản trị" : "Trang quản trị (thử nghiệm)"}</Text>
          <ChevronRight size={20} color={COLORS.inkSubtle} />
        </Pressable>}
      </View>}
      {children}
      <Pressable style={styles.signedOutButton} onPress={() => setDialog('logout')} accessibilityLabel="Đăng xuất" accessibilityRole="button"><Se121SharedAsset source={PROFILE_ASSETS.logout} width={18} nativeFallback={<LogOut size={18} color={COLORS.validation} />} /><Text style={styles.signedOutText}>Đăng xuất</Text></Pressable>
    </ScrollView>

    <Modal visible={motion.presented} transparent animationType="none" onRequestClose={closeDialog}>
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: isSheet ? 'flex-end' : 'center', alignItems: 'center', paddingHorizontal: isSheet ? 0 : gutter, paddingTop: insets.top + 12, paddingBottom: isSheet ? 0 : insets.bottom + 12 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled={Platform.OS !== 'web'}>
        <Animated.View style={[StyleSheet.absoluteFill, motion.backdropStyle]}><Pressable accessibilityRole="button" accessibilityLabel="Đóng hộp thoại" onPress={closeDialog} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.56)' }]} /></Animated.View>
        <Animated.View key={displayDialog} accessibilityViewIsModal testID="profile-overlay-panel" style={[{ width: '100%', maxWidth: isSheet ? 600 : 440, maxHeight: '100%' }, motion.panelStyle]}>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} showsVerticalScrollIndicator={false}>
    <ProfileSheet visible={displayDialog === 'settings'} onClose={closeDialog} title="Cài đặt" height={348}>
      <View style={styles.settingRow}><Text style={styles.notificationLabel}>Thông báo đặt phòng</Text>{Platform.OS === 'web' && draftNotifications ? <Pressable onPress={() => setDraftNotifications(false)} accessibilityRole="switch" accessibilityLabel="Bật hoặc tắt thông báo đặt phòng" accessibilityState={{ checked: true }} aria-checked={true} style={styles.notificationToggle}><Se121SharedAsset source={PROFILE_ASSETS.settingsOn} width={50} height={28} nativeFallback={<Switch value={draftNotifications} onValueChange={setDraftNotifications} trackColor={{ false: COLORS.borderSage, true: COLORS.actionTeal }} thumbColor={COLORS.bgWhite} />} /></Pressable> : <Switch value={draftNotifications} onValueChange={setDraftNotifications} accessibilityLabel="Bật hoặc tắt thông báo đặt phòng" trackColor={{ false: COLORS.borderSage, true: COLORS.actionTeal }} thumbColor={COLORS.bgWhite} />}</View>
      <Pressable style={[styles.settingRow, styles.changePasswordRow]} onPress={openPassword} accessibilityRole="button" accessibilityLabel="Đổi mật khẩu"><View><Text style={styles.settingText}>Đổi mật khẩu</Text><Text style={styles.settingHint}>Cập nhật mật khẩu tài khoản</Text></View><Se121SharedAsset source={PROFILE_ASSETS.settingsChevron} width={18} nativeFallback={<ChevronRight size={18} color={COLORS.inkSubtle} />} /></Pressable>
      <Pressable accessibilityRole="button" style={styles.sheetPrimaryButton} onPress={() => { setNotifications(draftNotifications); setNotice(''); notify("Đã lưu cài đặt trong phiên thử nghiệm."); closeDialog(); }}><Text style={styles.settingsSubmitText}>Lưu cài đặt</Text></Pressable>
      <Pressable accessibilityRole="button" style={styles.settingsCancelButton} onPress={closeDialog}><Text style={styles.settingsCancelText}>Đóng</Text></Pressable>
    </ProfileSheet>
    <ProfileSheet visible={displayDialog === 'category'} onClose={() => setDialog('report')} title="Chọn danh mục" height={388} titleGap={12} category>
      {CATEGORIES.map((item) => <Pressable key={item} style={styles.categoryRow} onPress={() => { setCategory(item); setDialog('report'); }} accessibilityRole="button"><Text style={styles.settingText}>{item}</Text></Pressable>)}
    </ProfileSheet>
    <ProfileSheet visible={displayDialog === 'language'} onClose={closeDialog} title="Ngôn ngữ" height={268} titleGap={12}>
      {['Tiếng Việt'].map((option, index) => <Pressable key={option} style={[styles.choiceRow, index === 2 && styles.lastChoiceRow]} disabled={index > 0} accessibilityState={{ disabled: index > 0 }} onPress={() => { setLanguage(option); closeDialog(); }} accessibilityRole="button" accessibilityLabel={option} aria-disabled={index > 0}><Text style={styles.choiceText}>{option}</Text></Pressable>)}
    </ProfileSheet>
    <LogoutDialog visible={displayDialog === 'logout'} onClose={closeDialog} confirm={logOut} busy={busy} error={error} />

    {(displayDialog === 'edit' || displayDialog === 'password' || displayDialog === 'report') && <View style={[styles.modalCard, displayDialog === 'edit' ? styles.editModalCard : styles.tallModalCard]}>
      {displayDialog === 'edit' && <>
        <Text accessibilityRole="header" style={styles.modalTitle}>Chỉnh sửa hồ sơ</Text>
        <Text style={styles.modalHint}>Cập nhật thông tin liên hệ để nhận hỗ trợ khi cần.</Text>
        <Input label="Họ và tên" accessibilityLabel="Họ và tên" editable={!busy} maxLength={100} value={draftName} onChangeText={setDraftName} autoComplete="name" />
        <Input label={account ? 'Số điện thoại' : 'Email'} accessibilityLabel={account ? 'Số điện thoại' : 'Email'}
          value={account ? draftPhone : draftEmail} editable={!busy} maxLength={account ? 30 : 254}
          onChangeText={account ? setDraftPhone : setDraftEmail} keyboardType={account ? 'phone-pad' : 'email-address'} autoCapitalize="none" />
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <Button title="Lưu thay đổi" loading={busy} fullWidth onPress={saveProfile} />
      </>}
      {displayDialog === 'password' && <>
        <Text accessibilityRole="header" style={styles.modalTitle}>Đổi mật khẩu</Text>
        <Text style={styles.modalHint}>Mật khẩu mới cần có ít nhất 8 ký tự.</Text>
        {([{ label: 'Mật khẩu hiện tại', value: currentPassword, setter: setCurrentPassword },
          { label: 'Mật khẩu mới', value: newPassword, setter: setNewPassword },
          { label: 'Xác nhận mật khẩu mới', value: confirmPassword, setter: setConfirmPassword }] as const).map((field, index) =>
          <Input key={field.label} label={field.label} accessibilityLabel={field.label} editable={!busy} maxLength={72}
            value={field.value} onChangeText={field.setter} secureTextEntry autoCapitalize="none" autoCorrect={false}
            autoComplete={index === 0 ? 'current-password' : 'new-password'} />)}
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <Button title="Đổi mật khẩu" loading={busy} fullWidth onPress={savePassword} />
      </>}
      {displayDialog === 'report' && <>
        <Text accessibilityRole="header" style={styles.modalTitle}>Báo lỗi (thử nghiệm)</Text>
        <Text style={styles.modalHint}>Mô tả vấn đề bạn gặp phải. Bản thử nghiệm chưa gửi báo cáo.</Text>
        <Pressable style={styles.categoryRow} onPress={() => setDialog('category')} accessibilityRole="button" accessibilityLabel="Chọn loại vấn đề">
          <Text style={styles.formValue}>{category}</Text>
        </Pressable>
        <Input label="Mô tả" accessibilityLabel="Mô tả" value={description} onChangeText={setDescription} multiline />
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <Button title="Xem thử báo cáo" fullWidth onPress={submitReport} />
      </>}
      <Pressable accessibilityRole="button" style={[styles.cancelButton, displayDialog === 'edit' && styles.editCancelButton]} onPress={closeDialog}><Text style={[styles.cancelText, displayDialog === 'edit' && styles.editCancelText]}>Đóng</Text></Pressable>
    </View>}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  </MotionScreen>;
}

const styles = StyleSheet.create({
  initialAvatar: { alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surfaceSage },
  initialText: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 28, color: COLORS.primary },
  identityDetails: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 16 },
  identityMeta: { fontFamily: TYPOGRAPHY.families.semibold, color: COLORS.primary, fontSize: 12 },
  screen: { flex: 1, backgroundColor: COLORS.bgMain },
  header: { minHeight: SIZES.appBar, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  back: { width: SIZES.iconButton, height: SIZES.iconButton, alignItems: 'center', justifyContent: 'center' },
  brand: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 24, lineHeight: 32, letterSpacing: -0.24 },
  content: { paddingHorizontal: SPACING.xl, paddingTop: 16, paddingBottom: 24 },
  profileStack: { flexDirection: 'column', alignItems: 'flex-start' },
  profileCard: { minHeight: 120, paddingVertical: 16, borderRadius: RADII.md, backgroundColor: COLORS.bgMain, flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarShadow: { width: 72, height: 72, borderRadius: RADII.full, backgroundColor: COLORS.bgSurface, ...Platform.select({ web: { boxShadow: '0px 3px 8px rgba(0,0,0,0.07)' }, default: { shadowColor: '#000000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.07, shadowRadius: 4, elevation: 2 } }) },
  avatar: { width: 72, height: 72, borderRadius: RADII.full, borderWidth: 2, borderColor: COLORS.borderLight },
  profileInfo: { flexGrow: 1, flexShrink: 1, minWidth: 0, alignItems: 'flex-start', gap: 4 },
  name: { width: '100%', color: COLORS.textPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 24 },
  email: { width: '100%', color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, lineHeight: 18 },
  editButton: { maxWidth: '100%', minWidth: 116, minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, marginTop: 0, borderRadius: RADII.md, borderWidth: 1, borderColor: COLORS.borderControl, backgroundColor: COLORS.bgSecondary, alignItems: 'center', justifyContent: 'center' },
  editText: { textAlign: 'center', color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13, lineHeight: 20 },
  notice: { marginTop: 12, color: COLORS.actionTeal, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 18 },
  rewardCard: { minHeight: 120, marginTop: 16, padding: 16, borderRadius: RADII.promo, overflow: 'hidden', backgroundColor: COLORS.primaryContainer },
  rewardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rewardLabel: { flexShrink: 1, color: COLORS.primary, opacity: 0.9, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  pointsLine: { minHeight: 48, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 8, marginTop: 8 },
  points: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 32, lineHeight: 40, letterSpacing: -0.64 },
  pointsUnit: { color: COLORS.primary, opacity: 0.8, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  walletButton: { maxWidth: '100%', minHeight: 48, paddingVertical: 10, alignSelf: 'flex-start', marginTop: 0, paddingHorizontal: 16, borderRadius: RADII.md, backgroundColor: COLORS.bgSecondary, flexDirection: 'row', alignItems: 'center', gap: 8 },
  walletText: { flexShrink: 1, color: COLORS.primaryActive, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  menuCard: { marginTop: 24, paddingVertical: 4, borderTopWidth: 1, borderColor: COLORS.borderLight },
  menuRow: { minHeight: 56, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 16 },
  menuIcon: { width: 36, height: 36, borderRadius: RADII.md, backgroundColor: COLORS.surfaceMint, alignItems: 'center', justifyContent: 'center' },
  menuText: { flex: 1, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.medium, fontSize: 14, lineHeight: 24 },
  menuValue: { flexShrink: 1, maxWidth: '40%', textAlign: 'right', color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.medium, fontSize: 14, lineHeight: 20 },
  signedOutButton: { minHeight: SIZES.button, paddingVertical: 12, marginTop: 20, borderRadius: 20, borderWidth: 1, borderColor: COLORS.errorBg, backgroundColor: COLORS.errorBg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  signedOutText: { color: COLORS.validation, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  settingRow: { minHeight: 64, marginBottom: 16, paddingHorizontal: 16, borderRadius: SPACING.md, backgroundColor: COLORS.surfaceSage, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  notificationLabel: { flexShrink: 1, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22 },
  notificationToggle: { minWidth: 50, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  changePasswordRow: { minHeight: 56, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 14, backgroundColor: COLORS.bgSurface },
  settingText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.medium, fontSize: 14, lineHeight: 20 },
  settingHint: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 14 },
  sheetPrimaryButton: { paddingVertical: 10, minHeight: 48, borderRadius: 12, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' },
  settingsSubmitText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22 },
  settingsCancelButton: { paddingVertical: 10, minHeight: 48, marginTop: 16, alignItems: 'center', justifyContent: 'center' },
  settingsCancelText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22 },
  categoryRow: { minHeight: 48, paddingHorizontal: 16, marginBottom: 12, borderRadius: 14, borderWidth: 1, borderColor: COLORS.borderLight, backgroundColor: COLORS.surfacePale, justifyContent: 'center' },
  choiceRow: { minHeight: 52, paddingVertical: 12, paddingHorizontal: 16, marginBottom: 12, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 14, backgroundColor: COLORS.bgSurface, justifyContent: 'center' },
  lastChoiceRow: { marginBottom: 0 },
  choiceText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  contextCard: { padding: 24, gap: 16, borderRadius: 24, backgroundColor: COLORS.bgSurface, alignItems: 'center' },
  contextTitle: { width: '100%', color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, textAlign: 'center' },
  contextDescription: { width: '100%', color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  contextConfirm: { width: '100%', minHeight: 48, paddingVertical: 12, borderRadius: 24, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' },
  contextConfirmText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
  sheetCard: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 24, borderTopLeftRadius: RADII.promo, borderTopRightRadius: RADII.promo, backgroundColor: COLORS.bgSurface, ...Platform.select<ViewStyle>({ web: { boxShadow: '0px -7px 26px rgba(5,41,33,0.08)' }, default: { shadowColor: COLORS.textSecondary, shadowOffset: { width: 0, height: -7 }, shadowOpacity: 0.08, shadowRadius: 13, elevation: 14 } }) },
  categorySheetCard: { ...Platform.select<ViewStyle>({ web: { boxShadow: '0px -7px 26px rgba(5,31,26,0.10)' }, default: { shadowColor: COLORS.textSecondary, shadowOpacity: 0.10 } }) },
  sheetTitle: { marginBottom: 16, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  modalCard: { padding: 24, borderRadius: RADII.promo, backgroundColor: COLORS.bgSurface, ...Platform.select<ViewStyle>({ web: { boxShadow: '0px 10px 28px rgba(5,31,26,0.12)' }, default: { shadowColor: COLORS.textSecondary, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.12, shadowRadius: 14, elevation: 12 } }) },
  editModalCard: { gap: 8 },
  tallModalCard: { gap: 8 },
  modalTitle: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28, textAlign: 'center' },
  modalHint: { marginTop: 14, marginBottom: 14, color: COLORS.inkSubtle, fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  editCancelButton: { marginTop: 14 },
  editCancelText: { lineHeight: 20 },
  formValue: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.medium, fontSize: 13 },
  error: { color: COLORS.validation, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, marginBottom: 12 },
  cancelButton: { paddingVertical: 10, minHeight: 48, marginTop: 8, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.medium, fontSize: 14 },
});
