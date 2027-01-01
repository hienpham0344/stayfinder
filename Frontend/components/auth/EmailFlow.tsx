import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { apiEnabled, ApiError, stayApi } from '../../services/api';
import { CheckCircle2, Eye, EyeOff, Mail, Lock } from '../../constants/icons';
import { TYPOGRAPHY } from '../../constants/tokens';
import { AppText as Text } from '../ui/AppText';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';

type Step = 'request' | 'sent' | 'confirm' | 'invalid' | 'done';
type Props = { flow: string; initialEmail: string; onBack: () => void; onTop: () => void };

export function EmailFlow({ flow, initialEmail, onBack, onTop }: Props) {
  const verify = ['verify', 'registered', 'resend'].includes(flow);
  const [token] = useState(() => Platform.OS === 'web' ? window.location.hash.slice(1) : '');
  // Keep the bearer link in memory only once the form is open.
  useEffect(() => {
    if (Platform.OS === 'web' && token && (flow === 'verify' || flow === 'reset')) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
  }, [flow, token]);
  const [step, setStep] = useState<Step>(() => {
    if (flow === 'registered') return 'sent';
    if (flow === 'verify' || flow === 'reset') return !apiEnabled || /^[A-Za-z0-9_-]{43}$/.test(token) ? 'confirm' : 'invalid';
    return 'request';
  });
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [until, setUntil] = useState(() => flow === 'registered' ? Date.now() + 60000 : 0);
  const [now, setNow] = useState(Date.now);
  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    if (step !== 'sent' || !until) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= until) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [step, until]);
  function go(next: Step) {
    setError(''); setShow(false); setPassword(''); setConfirm(''); setStep(next); onTop();
  }
  async function submit() {
    if (pending.current) return;
    if (step === 'done') return onBack();
    if (step === 'invalid') return go('request');
    if (step === 'sent' && seconds > 0) return;
    pending.current = true;
    setBusy(true); setError('');
    try {
      if (step === 'request' || step === 'sent') {
        const address = email.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw Error('Nhập địa chỉ email hợp lệ.');
        if (apiEnabled) {
          if (verify) await stayApi.resendVerification(address);
          else await stayApi.forgotPassword(address);
        }
        setEmail(address); setNow(Date.now()); setUntil(Date.now() + 60000); go('sent');
      } else {
        if (password.length < 8 || !password.trim()) throw Error('Mật khẩu cần ít nhất 8 ký tự.');
        if (!verify && confirm !== password) throw Error('Mật khẩu xác nhận chưa khớp.');
        if (apiEnabled) {
          if (verify) await stayApi.verifyEmail(token, password);
          else await stayApi.resetPassword(token, password);
        }
        go('done');
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === 'RESET_LINK_INVALID') go('invalid');
      else if (e instanceof ApiError && e.status === 401) setError('Mật khẩu đăng ký chưa đúng.');
      else setError(e instanceof Error ? e.message : 'Không thể xử lý. Vui lòng thử lại.');
    } finally { pending.current = false; setBusy(false); }
  }
  const title = {
    request: verify ? 'Gửi lại email xác minh' : 'Quên mật khẩu?',
    sent: 'Kiểm tra email', confirm: verify ? 'Xác minh email' : 'Đặt lại mật khẩu',
    invalid: 'Liên kết không còn hiệu lực', done: verify ? 'Email đã được xác minh' : 'Đã đổi mật khẩu',
  }[step];
  const description = {
    request: verify ? 'Nhập email bạn vừa đăng ký để nhận liên kết xác minh mới.' : 'Nhập email đăng nhập để nhận liên kết đặt lại mật khẩu.',
    sent: (verify ? 'Nếu có đăng ký đang chờ xác minh' : 'Nếu email này gắn với tài khoản đang hoạt động') +
      ', bạn sẽ nhận được thư tại ' + email + '. Liên kết có hiệu lực trong ' + (verify ? '30' : '15') + ' phút.',
    confirm: verify ? 'Nhập mật khẩu bạn đã chọn khi đăng ký để xác nhận tài khoản.' : 'Chọn mật khẩu mới từ 8 ký tự, tối đa 72 byte.',
    invalid: 'Hãy mở email mới nhất hoặc yêu cầu liên kết khác. Mỗi liên kết chỉ dùng được một lần.',
    done: verify ? 'Bạn có thể đăng nhập để bắt đầu đặt phòng.' : 'Các phiên đăng nhập cũ đã hết hiệu lực. Hãy đăng nhập bằng mật khẩu mới.',
  }[step];
  const label = {
    request: verify ? 'Gửi email xác minh' : 'Gửi liên kết đặt lại mật khẩu',
    sent: seconds ? 'Gửi lại sau ' + seconds + ' giây' : 'Gửi lại email',
    confirm: verify ? 'Xác minh tài khoản' : 'Lưu mật khẩu mới',
    invalid: 'Yêu cầu liên kết mới', done: 'Đăng nhập',
  }[step];
  const Icon = step === 'done' ? CheckCircle2 : step === 'confirm' ? Lock : Mail;
  return <>
    <View style={s.badge}><Icon color="#A85633" size={28}/></View>
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={s.title}>{title}</Text>
      <Text style={s.body}>{description}</Text>
    </View>
    {!apiEnabled && <Text style={s.accent}>Bản xem trước · Không gửi email hoặc thay đổi tài khoản. Chỉ dùng dữ liệu mẫu.</Text>}
    {step === 'request' && <Input theme="light" label="Email" placeholder="ban@example.com" value={email} editable={!busy}
      keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} maxLength={254}
      leftIcon={<Mail size={18} color="#777777"/>} onChangeText={setEmail} onSubmitEditing={() => void submit()} />}
    {step === 'confirm' && <View>
      <Input theme="light" label={verify ? 'Mật khẩu đã đăng ký' : 'Mật khẩu mới'} value={password} onChangeText={setPassword}
        autoCapitalize="none" editable={!busy} secureTextEntry={!show} autoComplete={verify ? 'current-password' : 'new-password'}
        rightIcon={<Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          onPress={() => setShow(!show)}>{show ? <EyeOff size={18}/> : <Eye size={18}/>}</Pressable>} />
      {!verify && <Input theme="light" label="Xác nhận mật khẩu mới" value={confirm} onChangeText={setConfirm} editable={!busy}
        autoCapitalize="none" autoComplete="new-password" secureTextEntry={!show} onSubmitEditing={() => void submit()} />}
    </View>}
    {!!error && <Text accessibilityRole="alert" style={s.accent}>{error}</Text>}
    <Button fullWidth theme="light" title={label} loading={busy} disabled={busy || (step === 'sent' && seconds > 0)}
      style={s.primary} onPress={() => void submit()} />
    {step === 'sent' && !apiEnabled && <Button theme="light" variant="outline" style={s.secondary} textStyle={s.accent} title="Xem thử bước tiếp theo" onPress={() => go('confirm')} />}
    {step === 'sent' && <Button theme="light" variant="outline" style={s.secondary} textStyle={s.accent} disabled={busy} title="Dùng email khác" onPress={() => go('request')} />}
    {step !== 'done' && <Button theme="light" variant="outline" style={s.secondary} textStyle={s.accent} disabled={busy} title="Quay lại đăng nhập" onPress={onBack} />}
  </>;
}

const s = StyleSheet.create({
  title: { fontFamily: TYPOGRAPHY.families.bold, fontSize: 26, color: '#282B31' },
  badge: { backgroundColor: '#F5E5D9', padding: 15, borderRadius: 32, alignSelf: 'flex-start' },
  body: { fontSize: 15, color: '#605F60' },
  secondary: { borderColor: '#DFC5B6', borderRadius: 12, minHeight: 48 },
  primary: { minHeight: 54, backgroundColor: '#AA5634', borderRadius: 12 },
  accent: { color: '#984A2D', fontFamily: TYPOGRAPHY.families.semibold },
});
