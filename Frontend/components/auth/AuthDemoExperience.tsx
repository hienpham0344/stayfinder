import { MotionScreen } from '../ui/MotionScreen';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '../../constants/tokens';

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
  const [mode, setMode] = useState<Mode>(authenticate ? 'login' : 'signed-out');
  useEffect(() => setMode(requestedMode), [requestedMode]);
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const signedOutReveal = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (mode !== 'signed-out') return;
    let cancelled = false;
    let animation: Animated.CompositeAnimation | undefined;
    const applyMotionPreference = (reduceMotion: boolean) => {
      if (cancelled) return;
      animation?.stop();
      signedOutReveal.setValue(reduceMotion ? 1 : 0);
      if (reduceMotion) return;
      animation = Animated.timing(signedOutReveal, { toValue: 1, duration: 200, easing: Easing.bezier(0, 0, 0.58, 1), useNativeDriver: true });
      animation.start();
    };
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', applyMotionPreference);
    AccessibilityInfo.isReduceMotionEnabled().then(applyMotionPreference).catch(() => applyMotionPreference(true));
    return () => { cancelled = true; subscription.remove(); animation?.stop(); };
  }, [mode, signedOutReveal]);
  const goMode = (next: Mode) => {
    if (pending.current) return;
    setNotice(''); setError(''); setPassword('');
    if (authenticate) router.setParams({ mode: next });
    else router.push(routeFor(next));
  };
  const submit = async () => {
    if (pending.current || mode === 'signed-out') return;
    setNotice(''); setError('');
    if (mode === 'create' && !name.trim()) { setError('Enter your full name.'); return; }
    if (!email.trim() || (!authenticate && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) { setError('Enter a valid email address.'); return; }
    if (authenticate && password.length > 72) { setError('Use a password of at most 72 characters.'); return; }
    if (!password || ((mode === 'create' || !authenticate) && password.length < 8)) {
      setError(mode === 'login' && authenticate ? 'Enter your password.' : 'Use a password of at least 8 characters.'); return;
    }
    if (!authenticate) {
      setPassword(''); setNotice(mode === 'login' ? 'You are signed in for this demo session.' : 'Your demo account is ready.'); return;
    }
    pending.current = true; setBusy(true);
    try { await authenticate(mode, name.trim(), email.trim(), password); setPassword(''); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to sign in. Please try again.'); }
    finally { pending.current = false; setBusy(false); }
  };

  if (mode === 'signed-out') return <View style={styles.signedOutScreen}><View style={styles.centerWrap}><Animated.View style={[styles.signedOutCard, { opacity: signedOutReveal, transform: [{ scale: signedOutReveal.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1] }) }] }]} ><Text style={styles.signedOutTitle}>You’re signed out</Text><Text style={styles.signedOutText}>Sign in to manage your bookings, rewards and saved stays.</Text><Pressable style={styles.primaryButton} onPress={() => goMode('login')} accessibilityRole="button" accessibilityLabel="Sign in"><Text style={styles.primaryText}>Sign in</Text></Pressable><Pressable style={styles.ghostButton} onPress={() => router.dismissTo(authenticate || guestProfile ? '/' : '/(tabs)/profile')} accessibilityRole="button" accessibilityLabel="Continue as guest"><Text style={styles.ghostText}>Continue as guest</Text></Pressable></Animated.View></View></View>;

  return <MotionScreen style={{ flex: 1 }}><KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView contentContainerStyle={[styles.content, { paddingTop: Math.max(insets.top + 24, 48), paddingBottom: insets.bottom + 40 }]} keyboardShouldPersistTaps="handled">
    <View style={styles.brandSlot}><Text style={styles.brand}>StayFinder</Text></View>
    <View style={styles.titleSlot}><Text style={styles.title}>{mode === 'login' ? 'Welcome back' : 'Create an account'}</Text></View>
    <View style={styles.subtitleSlot}><Text style={styles.subtitle}>{mode === 'login' ? 'Sign in to continue planning your next stay.' : 'Save stays and manage every trip in one place.'}</Text></View>
    {mode === 'create' && <View style={[styles.field, styles.firstField]}><View style={styles.labelSlot}><Text style={styles.label}>Full name</Text></View><TextInput accessibilityLabel="Full name" maxLength={100} editable={!busy} value={name} onChangeText={setName} placeholder="Full name" placeholderTextColor={COLORS.inkNavy} style={styles.input} autoComplete="name" /></View>}
    <View style={[styles.field, mode === 'login' && styles.firstField]}><View style={styles.labelSlot}><Text style={styles.label}>Email</Text></View><TextInput accessibilityLabel="Email" maxLength={254} editable={!busy} value={email} onChangeText={setEmail} placeholder="Email address" placeholderTextColor={COLORS.inkNavy} style={styles.input} keyboardType="email-address" autoCapitalize="none" autoComplete="email" /></View>
    <View style={styles.field}><View style={styles.labelSlot}><Text style={styles.label}>Password</Text></View><TextInput accessibilityLabel="Password" editable={!busy} autoComplete={mode === 'create' ? 'new-password' : 'current-password'} value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor={COLORS.inkNavy} style={styles.input} secureTextEntry /></View>
    <View style={styles.feedbackSlot}>{!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}{!!notice && <Text style={styles.notice}>{notice}</Text>}</View>
    <Pressable style={[styles.primaryButton, styles.formSubmitButton]} disabled={busy} accessibilityState={{ busy, disabled: busy }} onPress={() => void submit()} accessibilityRole="button" accessibilityLabel={mode === 'login' ? 'Log in' : 'Create account'}><Text style={styles.primaryText}>{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}</Text></Pressable>
    {!authenticate && <><View style={styles.separatorSlot}><Text style={styles.separatorText}>or continue with</Text></View>
    <View style={styles.socialRow}><Pressable style={styles.socialButton} onPress={() => { setError(''); setNotice('Social sign-in is not connected in this demo.'); }} accessibilityRole="button" accessibilityLabel="Continue with Google"><Text style={styles.socialText}>G  Google</Text></Pressable><Pressable style={styles.socialButton} onPress={() => { setError(''); setNotice('Social sign-in is not connected in this demo.'); }} accessibilityRole="button" accessibilityLabel="Continue with Facebook"><Text style={styles.socialText}>f  Facebook</Text></Pressable></View></>}
    <Pressable style={styles.switchMode} onPress={() => goMode(mode === 'login' ? 'create' : 'login')} accessibilityRole="button" accessibilityLabel={mode === 'login' ? 'Create account' : 'Log in'}><Text style={styles.switchText}>{mode === 'login' ? 'New to StayFinder? Create account' : 'Already have an account? Log in'}</Text></Pressable>
  </ScrollView></KeyboardAvoidingView></MotionScreen>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bgSurface },
  signedOutScreen: { flex: 1, backgroundColor: COLORS.bgSurface },
  centerWrap: { flex: 1, justifyContent: 'flex-start', paddingHorizontal: SPACING.xl, paddingTop: 220 },
  signedOutCard: { minHeight: 288, padding: 24, borderRadius: RADII.promo, backgroundColor: COLORS.bgSurface },
  signedOutTitle: { minHeight: 50, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  signedOutText: { minHeight: 50, marginTop: 16, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22 },
  primaryButton: { height: 48, marginTop: 16, borderRadius: RADII.full, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
  ghostButton: { height: 44, marginTop: 16, alignItems: 'center', justifyContent: 'center' },
  ghostText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
  content: { flexGrow: 1, paddingHorizontal: 24 },
  brandSlot: { height: 22, justifyContent: 'center' },
  brand: { color: COLORS.primaryActive, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 24, lineHeight: 32, letterSpacing: -0.24 },
  titleSlot: { height: 22, marginTop: 54, justifyContent: 'center' },
  title: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 28, lineHeight: 32, letterSpacing: -0.24 },
  subtitleSlot: { minHeight: 22, marginTop: 9, justifyContent: 'center' },
  subtitle: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.medium, fontSize: 14, lineHeight: 16 },
  field: { height: 64, marginTop: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6, gap: 4, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: SPACING.md, backgroundColor: COLORS.surfaceSage },
  firstField: { marginTop: 35 },
  labelSlot: { height: 22, justifyContent: 'center' },
  label: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  input: { height: 22, minHeight: 22, padding: 0, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  feedbackSlot: { minHeight: 22, marginTop: 12, justifyContent: 'center' },
  error: { color: COLORS.validation, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 16 },
  notice: { color: COLORS.actionTeal, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 18 },
  formSubmitButton: { height: 50, marginTop: 0 },
  separatorSlot: { minHeight: 22, marginTop: 20, justifyContent: 'center' },
  separatorText: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16, textAlign: 'center' },
  socialRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  socialButton: { flex: 1, height: 48, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: SPACING.md, alignItems: 'center', justifyContent: 'center' },
  socialText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  switchMode: { height: 48, marginTop: 14, alignItems: 'center', justifyContent: 'center' },
  switchText: { color: COLORS.primaryActive, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  demoDisclosure: { marginTop: 4, color: COLORS.inkSubtle, fontFamily: TYPOGRAPHY.families.regular, fontSize: 11, lineHeight: 16, textAlign: 'center' },
});
