import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { MotionScreen } from '../ui/MotionScreen';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ImageBackground, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { AppTextInput as TextInput } from '../ui/AppTextInput';
import { router, useLocalSearchParams } from 'expo-router';
import { useScreenLayout } from '../ui/useScreenLayout';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { EmailFlow } from './EmailFlow';
import { PartnerIntake } from './PartnerIntake';
import { BrandLogo } from '../ui/BrandLogo';
import { CheckCircle2, Eye, EyeOff, Lock, Mail, ShieldAlert, User } from '../../constants/icons';
import { RADII, SHADOWS, TYPOGRAPHY } from '../../constants/tokens';
import { utf8ByteLength } from '../../utils/frontendState';

type Mode = 'signed-out' | 'login' | 'create';
type AuthSubmit = (mode: 'login' | 'create', name: string, email: string, password: string) => Promise<void>;
const routeFor = (mode: Mode) => `/auth/demo?mode=${mode}` as never;

const LIGHT = {
  canvas: '#F8F6F2',
  card: '#FFFEFC',
  ink: '#282B31',
  muted: '#68717A',
  subtle: '#717170',
  accent: '#BD7656',
  segmentBg: '#F0EDE8',
  errorBg: '#FFF2EF',
  errorBorder: '#EFC9BD',
  errorText: '#A33F32',
  noticeBg: '#F1F5EF',
  noticeBorder: '#C8D7C2',
  noticeText: '#486345',
} as const;

export function AuthDemoExperience() {
  return <AuthExperience />;
}

export function AuthExperience({ authenticate, guestProfile = false }: { authenticate?: AuthSubmit; guestProfile?: boolean }) {
  const { mode: modeParam, intake, recovery, resume } = useLocalSearchParams<{ resume?: string; mode?: string; intake?: string; recovery?: string }>();
  const [emailFlow, setEmailFlow] = useState('');
  const flow = emailFlow || (recovery === 'verify' || recovery === 'reset' || recovery === 'forgot' ? recovery : '');
  const requestedMode: Mode = guestProfile ? 'signed-out' : modeParam === 'create' || modeParam === 'login' ? modeParam :
    authenticate && modeParam !== 'signed-out' ? 'login' : 'signed-out';
  const [mode, setMode] = useState<Mode>(requestedMode);
  const [hydrated, setHydrated] = useState(Platform.OS !== 'web');
  useEffect(() => { setMode(requestedMode); setHydrated(true); }, [requestedMode]);
  const { insets, compact, availableWidth, height } = useScreenLayout();
  const gutter = availableWidth < 500 ? 22 : 34;
  const heroHeight = Math.max(96, Math.min(175, availableWidth * 0.39, height * 0.21));
  const gradient = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const safeScreenInsets = { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right };
  const contentInsets = {
    paddingTop: 0,
    paddingBottom: Math.max(insets.bottom, 16) + 20,
    paddingHorizontal: 0,
  };
  const scrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const nameRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const emailRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const passwordRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const focusedInput = useRef<React.ElementRef<typeof TextInput> | null>(null);
  const focusFrame = useRef<number | null>(null);
  const revealFocusedInput = useCallback(() => {
    if (Platform.OS === 'web' || !Keyboard.isVisible()) return;
    if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
    focusFrame.current = requestAnimationFrame(() => {
      focusFrame.current = null;
      const input = focusedInput.current;
      if (input?.isFocused() && Keyboard.isVisible()) {
        scrollRef.current?.scrollResponderScrollNativeHandleToKeyboard(input, 16, true);
      }
    });
  }, []);
  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidShow', revealFocusedInput);
    return () => {
      subscription.remove();
      if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
    };
  }, [revealFocusedInput]);
  const focus = (input: React.ElementRef<typeof TextInput> | null) => {
    focusedInput.current = input;
    revealFocusedInput();
  };
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [partner, setPartner] = useState(false);
  const isPartner = mode === 'create' && (partner || intake === '1' || intake === 'apply' || (!authenticate && intake === 'preview'));
  const [confirmPassword, setConfirmPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState<'name' | 'email' | 'password' | null>(null);
  const invalid = (field: 'name' | 'email' | 'password', message: string) => {
    setErrorField(field); setError(message);
    ({ name: nameRef, email: emailRef, password: passwordRef })[field].current?.focus();
  };
  const clearFieldError = () => { if (errorField) { setError(''); setErrorField(null); } };
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const goMode = (next: Mode) => {
    if (pending.current) return;
    Keyboard.dismiss();
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setNotice(''); setError(''); setErrorField(null); setPassword(''); setShowPassword(false);
    setPartner(false);
    if (authenticate) router.setParams({ mode: next, intake: '' });
    else router.push(routeFor(next));
  };
  const openFlow = (next: string) => {
    Keyboard.dismiss();
    setPassword(''); setConfirmPassword(''); setShowPassword(false);
    setError(''); setNotice(''); setEmailFlow(next);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };
  const submit = async () => {
    if (pending.current || mode === 'signed-out') return;
    setNotice(''); setError(''); setErrorField(null);
    if (mode === 'create' && password !== confirmPassword) { setError('Mật khẩu xác nhận chưa khớp.'); return; }
    if (mode === 'create' && !name.trim()) { invalid('name', "Nhập họ và tên của bạn."); return; }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { invalid('email', "Nhập địa chỉ email hợp lệ."); return; }
    if (utf8ByteLength(password) > 72) { invalid('password', "Mật khẩu tối đa 72 byte UTF-8 (ký tự tiếng Việt có dấu chiếm nhiều byte)."); return; }
    if (!password || ((mode === 'create' || !authenticate) && password.length < 8)) {
      invalid('password', mode === 'login' && authenticate ? "Nhập mật khẩu của bạn." : "Mật khẩu cần có ít nhất 8 ký tự."); return;
    }
    Keyboard.dismiss();
    if (!authenticate) {
      if (mode === 'create') return openFlow('registered');
      setPassword(''); setNotice("Đã đăng nhập trong phiên thử nghiệm."); return;
    }
    pending.current = true; setBusy(true);
    try {
      await authenticate(mode, name.trim(), email.trim(), password);
      setPassword(''); setConfirmPassword('');
      if (mode === 'create') openFlow('registered');
    }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Không thể đăng nhập. Vui lòng thử lại."); }
    finally { pending.current = false; setBusy(false); }
  };

  if (!hydrated) return <View style={[styles.screen, safeScreenInsets]} testID="auth-shell">
    <View style={[styles.centerWrap, contentInsets]}>
      <View style={styles.authContent}>
        <Text accessibilityLiveRegion="polite" style={styles.subtitle}>Đang mở biểu mẫu…</Text>
      </View>
    </View>
  </View>;

  const isLogin = mode !== 'create';

  return <MotionScreen style={[styles.screen, safeScreenInsets]} testID="auth-responsive-screen">
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled={Platform.OS !== 'web'}>
      <ScrollView ref={scrollRef} testID="auth-form-scroll" style={styles.scroll}
        contentContainerStyle={[styles.content, contentInsets]} onLayout={revealFocusedInput}
        keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : Platform.OS === 'android' ? 'on-drag' : 'none'}>
        <View style={styles.authContent} testID="auth-form">
          <ImageBackground source={require('../../assets/images/auth/auth-hero.png')}
            resizeMode="cover" style={[styles.hero, { height: heroHeight }]}>
            <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
              <Defs>
                <LinearGradient id={gradient + 'side'} x1="0%" y1="0%" x2="100%" y2="0%">
                  <Stop offset="0" stopColor={LIGHT.canvas} />
                  <Stop offset="0.34" stopColor={LIGHT.canvas} stopOpacity={0.94} />
                  <Stop offset="0.62" stopColor={LIGHT.canvas} stopOpacity={0.06} />
                  <Stop offset="0.78" stopColor={LIGHT.canvas} stopOpacity={0} />
                  <Stop offset="0.84" stopColor={LIGHT.canvas} stopOpacity={0.06} />
                  <Stop offset="0.93" stopColor={LIGHT.canvas} stopOpacity={0.56} />
                  <Stop offset="0.995" stopColor={LIGHT.canvas} />
                </LinearGradient>
                <LinearGradient id={gradient + 'base'} x1="0%" y1="0%" x2="0%" y2="100%">
                  <Stop offset="0.01" stopColor={LIGHT.canvas} />
                  <Stop offset="0.09" stopColor={LIGHT.canvas} stopOpacity={0.58} />
                  <Stop offset="0.21" stopColor={LIGHT.canvas} stopOpacity={0.08} />
                  <Stop offset="0.30" stopColor={LIGHT.canvas} stopOpacity={0} />
                  <Stop offset="0.48" stopColor={LIGHT.canvas} stopOpacity={0} />
                  <Stop offset="0.62" stopColor={LIGHT.canvas} stopOpacity={0.13} />
                  <Stop offset="0.85" stopColor={LIGHT.canvas} stopOpacity={0.8} />
                  <Stop offset="0.99" stopColor={LIGHT.canvas} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill={'url(#' + gradient + 'side)'} />
              <Rect width="100%" height="100%" fill={'url(#' + gradient + 'base)'} />
            </Svg>
            <BrandLogo theme="warm" size={compact ? 'md' : 'lg'} style={{ marginHorizontal: gutter }} />
          </ImageBackground>
          <View style={[styles.form, { paddingHorizontal: gutter }]}>

            {flow ? <EmailFlow key={flow} flow={flow} initialEmail={email.trim()}
              onTop={() => scrollRef.current?.scrollTo({ y: 0, animated: false })}
              onBack={() => {
                openFlow('');
                if (recovery) router.replace('/auth/demo?mode=login');
                else goMode('login');
              }}
            /> : isPartner ? <PartnerIntake
              key={intake || 'new'} linked={intake === '1'} preview={!authenticate && intake === 'preview'}
              onTop={() => scrollRef.current?.scrollTo({ y: 0, animated: false })}
              onCustomer={() => { setPartner(false); router.setParams({ intake: '' }); }}
              onLogin={() => { setPartner(false); router.replace('/auth/demo?mode=login'); }}
            /> : mode === 'signed-out' ? <>
            <View style={styles.heading}>
              <Text accessibilityRole="header" style={styles.title}>Bạn chưa đăng nhập</Text>
              <Text style={styles.subtitle}>Đăng nhập để quản lý đơn đặt phòng, điểm thưởng và chỗ ở đã lưu.</Text>
            </View>
            <Button theme="light" size="lg" title="Đăng nhập" fullWidth style={styles.submitButton} textStyle={styles.submitText} onPress={() => goMode('login')} />
            <Button theme="light" variant="outline" size="lg" title="Tạo tài khoản mới" fullWidth style={styles.secondaryButton} onPress={() => goMode('create')} />
            <Pressable style={styles.guestContinue} onPress={() => router.dismissTo(authenticate || guestProfile ? '/' : '/(tabs)/profile')} accessibilityRole="button" accessibilityLabel="Tiếp tục khám phá">
              <Text style={styles.switchTextMuted}>Tiếp tục khám phá không cần tài khoản</Text>
            </Pressable>
            </> : <>

          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title}>
              {isLogin ? "Đăng nhập" : "Tạo tài khoản"}
            </Text>
            <Text style={styles.subtitle}>
              {isLogin && resume === '1' ? 'Phiên đã hết hạn. Đăng nhập lại bằng cùng tài khoản để tiếp tục đặt phòng và kiểm tra giá mới nhất.' : isLogin ? "Xem đơn đặt phòng và chỗ ở bạn đã lưu." : "Chọn đăng ký khách hàng hoặc gửi hồ sơ đối tác."}
            </Text>
          </View>

          <View style={styles.fields}>
            {!isLogin && <>
              <View style={styles.segmented} accessibilityRole="tablist">
                {(['customer', 'partner'] as const).map((kind) => <Pressable key={kind} accessibilityRole="tab" accessibilityState={{ selected: kind === 'customer' }} disabled={busy} onPress={() => { setPartner(kind === 'partner'); setPassword(''); setConfirmPassword(''); setError(''); }} style={[styles.segmentBtn, kind === 'customer' && styles.segmentBtnActive]}>
                  <Text style={[styles.segmentText, kind === 'customer' && styles.segmentTextActive]}>{kind === 'customer' ? 'Khách hàng' : 'Đối tác lưu trú'}</Text>
                </Pressable>)}
              </View>
            </>}
            {!isLogin && (
              <Input
                ref={nameRef}
                theme="light"
                label="Họ và tên"
                accessibilityLabel="Họ và tên"
                leftIcon={<User size={18} color={LIGHT.muted} strokeWidth={1.8} />}
                maxLength={100}
                editable={!busy}
                value={name}
                onChangeText={(value) => { setName(value); clearFieldError(); }}
                placeholder="Nguyễn Văn An"
                error={errorField === 'name' ? error : undefined}
                autoComplete="name"
                textContentType="name"
                autoCapitalize="words"
                returnKeyType="next"
                submitBehavior="submit"
                onFocus={() => focus(nameRef.current)}
                onSubmitEditing={() => emailRef.current?.focus()}
              />
            )}
            <Input
              ref={emailRef}
              theme="light"
              label="Email"
              accessibilityLabel="Email"
              leftIcon={<Mail size={18} color={LIGHT.muted} strokeWidth={1.8} />}
              maxLength={254}
              editable={!busy}
              value={email}
              onChangeText={(value) => { setEmail(value); clearFieldError(); }}
              placeholder="ban@example.com"
              error={errorField === 'email' ? error : undefined}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
              submitBehavior="submit"
              onFocus={() => focus(emailRef.current)}
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
            <Input
              ref={passwordRef}
              theme="light"
              label="Mật khẩu"
              accessibilityLabel="Mật khẩu"
              leftIcon={<Lock size={18} color={LIGHT.muted} strokeWidth={1.8} />}
              rightIcon={
                <Pressable
                  onPress={() => setShowPassword((prev) => !prev)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  {showPassword
                    ? <EyeOff size={18} color={LIGHT.muted} strokeWidth={1.8} />
                    : <Eye size={18} color={LIGHT.muted} strokeWidth={1.8} />}
                </Pressable>
              }
              editable={!busy}
              value={password}
              onChangeText={(value) => { setPassword(value); clearFieldError(); }}
              error={errorField === 'password' ? error : undefined}
              placeholder={isLogin ? 'Nhập mật khẩu của bạn' : 'Tối thiểu 8 ký tự'}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete={isLogin ? 'current-password' : 'new-password'}
              textContentType={isLogin ? 'password' : 'newPassword'}
              returnKeyType="done"
              submitBehavior="blurAndSubmit"
              onFocus={() => focus(passwordRef.current)}
              onSubmitEditing={() => void submit()}
            />
          </View>

          <View style={styles.actions}>
            {isLogin && <Pressable disabled={busy} accessibilityRole="button" style={styles.forgot} onPress={() => openFlow('forgot')}>
              <Text style={styles.emailLink}>Quên mật khẩu?</Text>
            </Pressable>}
            {!isLogin && <>
              <Input theme="light" label="Xác nhận mật khẩu" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry={!showPassword} editable={!busy} autoComplete="new-password" />
            </>}
            {!!error && !errorField && (
              <View testID="auth-feedback" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.errorBanner}>
                <ShieldAlert size={18} color={LIGHT.errorText} strokeWidth={1.8} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}
            {!!notice && (
              <View accessibilityLiveRegion="polite" style={styles.noticeBanner}>
                <CheckCircle2 size={18} color={LIGHT.noticeText} strokeWidth={1.8} />
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            )}
            <Button
              testID="auth-submit"
              theme="light"
              size="lg"
              title={busy ? 'Đang xử lý…' : isLogin ? 'Đăng nhập' : 'Tạo tài khoản'}
              accessibilityLabel={isLogin ? 'Đăng nhập' : 'Tạo tài khoản'}
              loading={busy}
              fullWidth
              style={styles.submitButton}
              textStyle={styles.submitText}
              onPress={() => void submit()}
            />
            <Pressable
              style={styles.switchMode}
              disabled={busy}
              accessibilityState={{ disabled: busy }}
              onPress={() => goMode(isLogin ? 'create' : 'login')}
              accessibilityRole="button"
              accessibilityLabel={isLogin ? "Tạo tài khoản" : "Đăng nhập"}
            >
              <Text style={styles.switchTextMuted}>
                {isLogin ? "Chưa có tài khoản? " : "Đã có tài khoản? "}
                <Text style={styles.switchTextAccent}>{isLogin ? "Đăng ký ngay" : "Đăng nhập"}</Text>
              </Text>
            </Pressable>
          </View>

          {isLogin && <Pressable accessibilityRole="button" disabled={busy} style={styles.guestContinue} onPress={() => openFlow('resend')}>
            <Text style={styles.emailLink}>Gửi lại email xác minh</Text>
          </Pressable>}
          <Text style={styles.legalNote}>
            Bằng việc tiếp tục, bạn đồng ý với Điều khoản dịch vụ và Chính sách bảo mật của StayFinder.
          </Text>
            </>}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </MotionScreen>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: LIGHT.canvas },
  scroll: { flex: 1 },
  content: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 0 },
  centerWrap: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  authContent: {
    width: '100%',
    maxWidth: 760,
    minWidth: 0,
    flexGrow: 1,
    backgroundColor: LIGHT.canvas,
  },
  hero: { overflow: 'hidden', width: '100%', justifyContent: 'flex-end', paddingBottom: 10 },
  form: { width: '100%', paddingTop: 4, paddingBottom: 28, gap: 18 },
  guestContinue: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  secondaryButton: { minHeight: 54, borderRadius: RADII.md, borderColor: '#D8D1C8' },
  submitButton: { minHeight: 56, borderRadius: RADII.md, backgroundColor: LIGHT.accent },
  submitText: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 16 },
  segmented: {
    flexDirection: 'row',
    backgroundColor: LIGHT.segmentBg,
    borderRadius: RADII.md,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  segmentBtnActive: {
    backgroundColor: LIGHT.card,
    ...SHADOWS.cardSoft,
  },
  segmentText: {
    color: LIGHT.muted,
    fontFamily: TYPOGRAPHY.families.medium,
    fontSize: 14,
    lineHeight: 20,
  },
  segmentTextActive: {
    color: LIGHT.ink,
    fontFamily: TYPOGRAPHY.families.semibold,
  },
  heading: { gap: 6 },
  title: {
    color: LIGHT.ink,
    fontFamily: TYPOGRAPHY.families.bold,
    fontSize: 26,
    lineHeight: 34,
    letterSpacing: -0.3,
  },
  subtitle: {
    color: LIGHT.muted,
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: 14,
    lineHeight: 21,
  },
  fields: { gap: 2 },
  actions: { gap: 12 },
  forgot: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', marginTop: -22 },
  emailLink: { fontFamily: TYPOGRAPHY.families.semibold, color: '#984A2D', fontSize: 14 },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: LIGHT.errorBg,
    borderWidth: 1,
    borderColor: LIGHT.errorBorder,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  errorText: {
    flex: 1,
    color: LIGHT.errorText,
    fontFamily: TYPOGRAPHY.families.medium,
    fontSize: 13,
    lineHeight: 19,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: LIGHT.noticeBg,
    borderWidth: 1,
    borderColor: LIGHT.noticeBorder,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  noticeText: {
    flex: 1,
    color: LIGHT.noticeText,
    fontFamily: TYPOGRAPHY.families.medium,
    fontSize: 13,
    lineHeight: 19,
  },
  switchMode: {
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchTextMuted: {
    color: LIGHT.muted,
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  switchTextAccent: {
    color: LIGHT.accent,
    fontFamily: TYPOGRAPHY.families.semibold,
  },
  legalNote: {
    color: LIGHT.subtle,
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
});
