import { MotionScreen } from '../ui/MotionScreen';
import { MotionView } from '../ui/MotionView';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { AppTextInput as TextInput } from '../ui/AppTextInput';
import { router, useLocalSearchParams } from 'expo-router';
import { useScreenLayout } from '../ui/useScreenLayout';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { utf8ByteLength } from '../../utils/frontendState';
import { COLORS, TYPOGRAPHY } from '../../constants/tokens';

type Mode = 'signed-out' | 'login' | 'create';
type AuthSubmit = (mode: 'login' | 'create', name: string, email: string, password: string) => Promise<void>;
const routeFor = (mode: Mode) => `/auth/demo?mode=${mode}` as never;

export function AuthDemoExperience() {
  return <AuthExperience />;
}

export function AuthExperience({ authenticate, guestProfile = false }: { authenticate?: AuthSubmit; guestProfile?: boolean }) {
  const { mode: modeParam } = useLocalSearchParams<{ mode?: string }>();
  const requestedMode: Mode = guestProfile ? 'signed-out' : modeParam === 'create' || modeParam === 'login' ? modeParam :
    authenticate && modeParam !== 'signed-out' ? 'login' : 'signed-out';
  const [mode, setMode] = useState<Mode>(requestedMode);
  const [hydrated, setHydrated] = useState(Platform.OS !== 'web');
  useEffect(() => { setMode(requestedMode); setHydrated(true); }, [requestedMode]);
  const { insets, compact, gutter } = useScreenLayout();
  const spacing = compact ? 16 : 24;
  const safeScreenInsets = { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right };
  const contentInsets = {
    paddingTop: spacing,
    paddingBottom: Math.max(insets.bottom, 16) + 16,
    paddingHorizontal: gutter,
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
    setNotice(''); setError(''); setErrorField(null); setPassword('');
    if (authenticate) router.setParams({ mode: next });
    else router.push(routeFor(next));
  };
  const submit = async () => {
    if (pending.current || mode === 'signed-out') return;
    setNotice(''); setError(''); setErrorField(null);
    if (mode === 'create' && !name.trim()) { invalid('name', "Nhập họ và tên của bạn."); return; }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { invalid('email', "Nhập địa chỉ email hợp lệ."); return; }
    if (utf8ByteLength(password) > 72) { invalid('password', "Mật khẩu tối đa 72 byte UTF-8 (ký tự tiếng Việt có dấu chiếm nhiều byte)."); return; }
    if (!password || ((mode === 'create' || !authenticate) && password.length < 8)) {
      invalid('password', mode === 'login' && authenticate ? "Nhập mật khẩu của bạn." : "Mật khẩu cần có ít nhất 8 ký tự."); return;
    }
    Keyboard.dismiss();
    if (!authenticate) {
      setPassword(''); setNotice(mode === 'login' ? "Đã đăng nhập trong phiên thử nghiệm." : "Tài khoản thử nghiệm đã sẵn sàng."); return;
    }
    pending.current = true; setBusy(true);
    try { await authenticate(mode, name.trim(), email.trim(), password); setPassword(''); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Không thể đăng nhập. Vui lòng thử lại."); }
    finally { pending.current = false; setBusy(false); }
  };

  if (!hydrated) return <View style={[styles.screen, safeScreenInsets]} testID="auth-shell">
    <View style={contentInsets}><Text style={styles.brand}>StayFinder</Text><Text accessibilityLiveRegion="polite" style={styles.subtitle}>Đang mở biểu mẫu…</Text></View>
  </View>;

  if (mode === 'signed-out') return <View style={[styles.screen, safeScreenInsets]}>
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.centerWrap, contentInsets]}>
      <MotionView style={styles.form} preset="scale">
        <Text style={styles.signedOutTitle}>Bạn chưa đăng nhập</Text>
        <Text style={[styles.subtitle, { marginTop: 12 }]}>Đăng nhập để quản lý đơn đặt phòng, điểm thưởng và chỗ ở đã lưu.</Text>
        <View style={[styles.actions, { marginTop: 24 }]}>
          <Button title="Đăng nhập" fullWidth onPress={() => goMode('login')} />
          <Pressable style={styles.switchMode} onPress={() => router.dismissTo(authenticate || guestProfile ? '/' : '/(tabs)/profile')} accessibilityRole="button" accessibilityLabel="Tiếp tục khám phá"><Text style={styles.switchText}>Tiếp tục khám phá</Text></Pressable>
        </View>
      </MotionView>
    </ScrollView>
  </View>;

  return <MotionScreen style={[styles.screen, safeScreenInsets]} testID="auth-responsive-screen">
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled={Platform.OS !== 'web'}>
      <ScrollView ref={scrollRef} testID="auth-form-scroll" style={styles.scroll}
        contentContainerStyle={[styles.content, contentInsets]} onLayout={revealFocusedInput}
        keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : Platform.OS === 'android' ? 'on-drag' : 'none'}>
        <View style={[styles.form, { gap: spacing }]} testID="auth-form">
          <Text style={styles.brand}>StayFinder</Text>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={[styles.title, compact && styles.compactTitle]}>{mode === 'login' ? "Đăng nhập" : "Tạo tài khoản"}</Text>
            <Text style={styles.subtitle}>{mode === 'login' ? "Xem đơn đặt phòng và chỗ ở bạn đã lưu." : "Lưu chỗ ở và quản lý đơn đặt phòng của bạn."}</Text>
          </View>
          <View style={styles.fields}>
            {mode === 'create' && <Input ref={nameRef} label="Họ và tên" accessibilityLabel="Họ và tên"
              maxLength={100} editable={!busy} value={name} onChangeText={(value) => { setName(value); clearFieldError(); }}
              placeholder="Nguyễn Văn An" error={errorField === 'name' ? error : undefined}
              autoComplete="name" textContentType="name" autoCapitalize="words" returnKeyType="next" submitBehavior="submit"
              onFocus={() => focus(nameRef.current)} onSubmitEditing={() => emailRef.current?.focus()} />}
            <Input ref={emailRef} label="Email" accessibilityLabel="Email"
              maxLength={254} editable={!busy} value={email} onChangeText={(value) => { setEmail(value); clearFieldError(); }}
              placeholder="ban@example.com" error={errorField === 'email' ? error : undefined}
              keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress"
              returnKeyType="next" submitBehavior="submit" onFocus={() => focus(emailRef.current)} onSubmitEditing={() => passwordRef.current?.focus()} />
            <Input ref={passwordRef} label="Mật khẩu" accessibilityLabel="Mật khẩu"
              editable={!busy} value={password} onChangeText={(value) => { setPassword(value); clearFieldError(); }}
              error={errorField === 'password' ? error : undefined} placeholder={mode === 'create' ? 'Ít nhất 8 ký tự' : 'Nhập mật khẩu'} secureTextEntry
              autoCapitalize="none" autoCorrect={false} autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
              textContentType={mode === 'create' ? 'newPassword' : 'password'}
              returnKeyType="done" submitBehavior="blurAndSubmit" onFocus={() => focus(passwordRef.current)} onSubmitEditing={() => void submit()} />
          </View>
          <View style={styles.actions}>
            {!!error && !errorField && <Text testID="auth-feedback" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
            {!!notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
            <Button testID="auth-submit" title={busy ? 'Đang xử lý…' : mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
              accessibilityLabel={mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'} loading={busy} fullWidth onPress={() => void submit()} />
            <Pressable style={styles.switchMode} disabled={busy} accessibilityState={{ disabled: busy }} onPress={() => goMode(mode === 'login' ? 'create' : 'login')} accessibilityRole="button" accessibilityLabel={mode === 'login' ? "Tạo tài khoản" : "Đăng nhập"}>
              <Text style={styles.switchText}>{mode === 'login' ? "Chưa có tài khoản? Đăng ký" : "Đã có tài khoản? Đăng nhập"}</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </MotionScreen>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bgSurface },
  scroll: { flex: 1 },
  content: { flexGrow: 1, alignItems: 'center' },
  centerWrap: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  form: { width: '100%', maxWidth: 440, minWidth: 0 },
  brand: { color: COLORS.primaryActive, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 24, lineHeight: 32, letterSpacing: -0.24 },
  heading: { gap: 8 },
  title: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 24, lineHeight: 34, letterSpacing: -0.24 },
  compactTitle: { fontSize: 24, lineHeight: 34 },
  signedOutTitle: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 24, lineHeight: 34 },
  subtitle: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22 },
  fields: { gap: 4 },
  actions: { gap: 12 },
  error: { color: COLORS.validation, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22 },
  notice: { color: COLORS.actionTeal, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22 },
  switchMode: { minHeight: 48, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  switchText: { color: COLORS.primaryActive, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 22, textAlign: 'center' },
});
