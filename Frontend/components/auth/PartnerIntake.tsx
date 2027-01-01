import React, { useEffect, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { ArrowLeft, ArrowRight, Building2, CheckCircle2, ChevronDown } from '../../constants/icons';
import { TYPOGRAPHY } from '../../constants/tokens';
import { apiEnabled, ApiError } from '../../services/api';
import { fields, Field, Profile, Proof, Receipt, intakeApi } from '../../services/intake';

const keys = Object.keys(fields) as Field[];
const limits = [100, 254, 20, 200, 32, 50, 400, 2000];
const attachments = { certificate: 'Giấy đăng ký kinh doanh', photo: 'Ảnh mặt tiền cơ sở lưu trú' };
const fileKeys = Object.keys(attachments) as (keyof Proof)[];
const titles = { PENDING: 'Đang chờ xét duyệt', APPROVED: 'Hồ sơ đã được duyệt', CHANGES: 'Cần bổ sung hồ sơ', REJECTED: 'Hồ sơ bị từ chối' };
const steps = ['Người đại diện', 'Cơ sở kinh doanh', 'Ảnh xác minh', 'Xem lại hồ sơ'];
const empty = Object.fromEntries(keys.map(k => [k, ''])) as Profile;

type Props = { preview: boolean; linked: boolean; onCustomer: () => void; onLogin: () => void; onTop: () => void };
export function PartnerIntake({ preview, linked, onCustomer, onLogin, onTop }: Props) {
  const [form, setForm] = useState(preview ? {
    representative: 'Nguyễn An', email: 'an@example.com', phone: '0900000000', taxCode: '0000000000',
    registrationNumber: 'DEMO', businessName: 'Nhà khách Mộc An', address: 'Đà Lạt', description: 'Nhà khách 8 phòng',
  } : empty);
  const [proof, setProof] = useState<Proof>({ certificate: '', photo: '' });
  const [step, setStep] = useState(0);
  const [token, setToken] = useState('');
  const [receipt, setReceipt] = useState<Receipt | undefined>(preview ? {
    id: 'DEMO', businessName: 'Nhà khách Mộc An', createdAt: new Date().toISOString(), status: 'PENDING',
  } : undefined);
  const [recover, setRecover] = useState(linked);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [details, setDetails] = useState(false);

  function move(next: number) {
    setStep(next);
    setMessage('');
    onTop();
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try { await action(); }
    catch (error) {
      setMessage(error instanceof ApiError && error.status === 409 ? 'Email đã có tài khoản hoặc hồ sơ. Hãy kiểm tra hộp thư.'
        : error instanceof ApiError && error.status === 404 ? 'Liên kết đã hết hạn hoặc đã được thay thế. Hãy mở email mới nhất.'
        : error instanceof Error ? error.message : 'Không thể kết nối. Vui lòng thử lại.');
    } finally { setBusy(false); }
  }
  useEffect(() => {
    if (!linked || Platform.OS !== 'web') return;
    const code = window.location.hash.slice(1);
    if (!/^[A-Za-z0-9_-]{43}$/.test(code)) return;
    let active = true;
    setToken(code);
    setBusy(true);
    intakeApi.status(code).then(r => {
      if (!active) return;
      setReceipt(r);
      if (r.form) setForm(r.form);
      setRecover(false);
    }).catch(() => {
      if (active) setMessage('Không mở được hồ sơ. Kiểm tra kết nối hoặc mở email mới nhất.');
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [linked]);

  function choose(key: keyof Proof) {
    if (Platform.OS !== 'web') return setMessage('Vui lòng dùng StayFinder trên trình duyệt để tải ảnh.');
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'image/jpeg,image/png';
    picker.onchange = () => {
      const file = picker.files?.[0];
      if (!file) return;
      if (file.size > 2000000 || !['image/jpeg','image/png'].includes(file.type)) return setMessage('Chọn ảnh JPG hoặc PNG tối đa 2 MB.');
      const reader = new FileReader();
      reader.onload = () => {
        const value = String(reader.result);
        setProof(old => ({ ...old, [key]: value }));
        setMessage('');
      };
      reader.onerror = () => setMessage('Không đọc được ảnh.');
      reader.readAsDataURL(file);
    };
    picker.click();
  }

  const current = step === 0 ? keys.slice(0, 3) : step === 1 ? keys.slice(3) : [];
  function next() {
    const missing = current.find(k => !form[k].trim());
    if (missing) return setMessage('Vui lòng nhập ' + fields[missing].toLowerCase() + '.');
    if (step === 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return setMessage('Email chưa hợp lệ.');
    if (step === 0 && !/^\+?\d{9,15}$/.test(form.phone.trim())) return setMessage('Số điện thoại cần 9–15 chữ số.');
    if (step === 1 && !/^\d{10}(\d{2}|-?\d{3})?$/.test(form.taxCode.trim())) return setMessage('Kiểm tra lại mã số thuế.');
    if (step === 2 && (!proof.certificate || !proof.photo)) return setMessage('Vui lòng chọn đủ hai ảnh.');
    if (step < 3) return move(step + 1);
    void run(async () => {
      const clean = Object.fromEntries(keys.map(k => [k, form[k].trim()])) as Profile;
      const result: Receipt = apiEnabled ? await intakeApi.submit(clean, proof, token || undefined)
        : { id: 'DEMO', businessName: clean.businessName, createdAt: new Date().toISOString(), status: 'PENDING' };
      setReceipt(result);
      setToken('');
      setProof({ certificate: '', photo: '' });
      setDetails(false);
      onTop();
    });
  }
  const action = (title: string, press: () => void) =>
    <Button theme="light" fullWidth size="lg" title={title} loading={busy} onPress={press} style={s.button} />;
  const link = (title: string, press: () => void) =>
    <Pressable accessibilityRole="button" disabled={busy} onPress={press} style={s.link}><Text style={s.accent}>{title}</Text></Pressable>;
  const summary = <View style={s.card}>{keys.map(k => <View key={k}><Text style={s.label}>{fields[k]}</Text><Text style={s.value}>{form[k]}</Text></View>)}</View>;
  const feedback = message ? <Text accessibilityRole="alert" style={s.accent}>{message}</Text> : null;
  const login = link('Quay lại đăng nhập', onLogin);

  if (done) return <><Text style={s.title}>Tài khoản đã kích hoạt</Text><Text style={s.body}>Dùng email và mật khẩu vừa tạo để vào trang đối tác.</Text>{login}</>;
  if (recover) return <>
    <Text style={s.title}>{busy ? 'Đang kiểm tra hồ sơ…' : 'Tra cứu hồ sơ'}</Text>
    <Text style={s.body}>Mở liên kết trong email mới nhất của StayFinder. Nếu chưa nhận được, bạn có thể yêu cầu gửi lại sau 5 phút.</Text>
    <Input theme="light" label="Email đăng ký" value={form.email} autoCapitalize="none" onChangeText={email => setForm({ ...form, email })} />
    {feedback}
    {action('Yêu cầu liên kết mới', () => void run(async () => {
      await intakeApi.resend(form.email.trim());
      setMessage('Nếu hồ sơ đủ điều kiện, bạn sẽ nhận được email mới.');
    }))}
    {login}
  </>;
  if (receipt) return <>
    <View style={s.center}>
      <View style={s.icon}><Building2 color="#A85633" size={32} /></View>
      <Text style={s.title}>{titles[receipt.status]}</Text>
      {!apiEnabled && <Text style={s.accent}>Bản xem trước · Hồ sơ chưa được gửi</Text>}
      <Text style={[s.body, { textAlign: 'center' }]}>{

        receipt.status === 'PENDING' ? 'StayFinder sẽ thông báo kết quả qua email. Bạn có thể đóng trang và mở lại từ email xác nhận.' :
        receipt.status === 'APPROVED' ? 'Đặt mật khẩu lần đầu để bắt đầu quản lý chỗ nghỉ.' : receipt.reason}</Text>
    </View>
    <View style={s.card}>
      <Text style={s.value}>{receipt.businessName}</Text>
      <Text style={s.body}>{form.email}</Text>
      <Text style={s.label}>Mã hồ sơ · {receipt.id}</Text>
      <Text style={s.label}>Ngày gửi · {new Date(receipt.createdAt).toLocaleDateString('vi-VN')}</Text>
      {receipt.status === 'PENDING' && <View style={s.row}><CheckCircle2 color="#578468" size={18}/><Text style={s.label}>Đã gửi</Text><View style={s.line}/><Text style={s.accent}>Xét duyệt</Text><View style={s.line}/><Text style={s.label}>Kết quả</Text></View>}
    </View>
    {receipt.status === 'APPROVED' && <>
      <Input theme="light" label="Mật khẩu mới" secureTextEntry value={password} onChangeText={setPassword} />
      <Input theme="light" label="Nhập lại mật khẩu" secureTextEntry value={confirm} onChangeText={setConfirm} />
      {action('Kích hoạt tài khoản', () => void run(async () => {
        if (password.length < 8 || !password.trim() || password !== confirm) throw Error('Mật khẩu cần ít nhất 8 ký tự và hai lần nhập phải khớp.');
        await intakeApi.activate(token, password);
        setPassword(''); setConfirm(''); setDone(true); onTop();
      }))}
    </>}
    {receipt.status === 'CHANGES' && action('Bổ sung hồ sơ', () => { setReceipt(undefined); move(0); })}
    {feedback}
    <View style={s.receiptActions}>
      <Button theme="light" fullWidth disabled={busy}
        title={details ? 'Thu gọn hồ sơ' : 'Xem thông tin hồ sơ'}
        variant={receipt.status === 'PENDING' ? 'primary' : 'outline'}
        style={receipt.status === 'PENDING' ? s.button : s.secondary}
        textStyle={receipt.status === 'PENDING' ? undefined : s.accent}
        icon={<ChevronDown size={18} color={receipt.status === 'PENDING' ? '#FFFFFF' : '#984A2D'}
          style={{ transform: [{ rotate: details ? '180deg' : '0deg' }] }} />}
        onPress={() => setDetails(!details)} />
      {details && summary}
      {!apiEnabled && <Button theme="light" variant="outline" fullWidth title="Quay lại đăng ký"
        icon={<ArrowLeft size={17} color="#984A2D" />} style={s.secondary} textStyle={s.accent}
        onPress={() => { onTop(); onCustomer(); }} />}
      <Button theme="light" variant="outline" fullWidth title="Quay lại đăng nhập" disabled={busy}
        icon={<ArrowRight size={17} color="#984A2D" />} style={s.secondary} textStyle={s.accent} onPress={onLogin} />
    </View>
  </>;
  return <>
    <Text style={s.title}>Đăng ký đối tác</Text>
    <Text style={s.body}>Sau khi duyệt hồ sơ, StayFinder sẽ gửi liên kết kích hoạt tài khoản qua email.</Text>
    {!apiEnabled && <Text style={s.accent}>Bản xem trước · Chỉ dùng thông tin và ảnh mẫu.</Text>}
    <View style={s.row}>{steps.map((name,i) => <View key={name} style={[s.line, i <= step && s.active]} />)}</View>
    <Text style={s.accent}>Bước {step + 1}/4 · {steps[step]}</Text>
    <View>{current.map(k => <Input key={k} theme="light" label={fields[k]} editable={!(token && k === 'email')}
      value={form[k]} maxLength={limits[keys.indexOf(k)]} multiline={k === 'description'}
      autoCapitalize={k === 'email' ? 'none' : 'sentences'} keyboardType={k === 'email' ? 'email-address' : k === 'phone' ? 'phone-pad' : 'default'}
      onChangeText={v => setForm({ ...form, [k]: v })}/>)}</View>
    {step === 3 && summary}
    {step >= 2 && <>
      <Text style={s.body}>Ảnh JPG hoặc PNG, tối đa 2 MB mỗi ảnh. Chỉ quản trị viên có quyền xem ảnh đã gửi.</Text>
      {fileKeys.map(k => <Pressable key={k} accessibilityRole="button" style={s.card} disabled={busy} onPress={() => choose(k)}>
        <Text style={s.value}>{attachments[k]}</Text>
        {!!proof[k] && <Image source={{ uri: proof[k] }} resizeMode="contain" style={{ height: 145 }} />}
        <Text style={s.accent}>{proof[k] ? 'Thay ảnh' : '+ Chọn ảnh'}</Text>
      </Pressable>)}
    </>}
    {feedback}
    {action(step < 3 ? 'Tiếp tục' : apiEnabled ? 'Gửi hồ sơ' : 'Xem thử màn chờ', next)}
    {step ? link('Quay lại', () => move(step - 1)) : token ? login : link('Đăng ký khách hàng', onCustomer)}
    {!step && apiEnabled && !token && link('Đã gửi hồ sơ? Tra cứu qua email', () => setRecover(true))}
  </>;
}

const s = StyleSheet.create({
  title: { fontFamily: TYPOGRAPHY.families.bold, fontSize: 25, color: '#282B31' },
  label: { color: '#656362', fontSize: 13 },
  value: { color: '#282B31', fontFamily: TYPOGRAPHY.families.semibold, fontSize: 16 },
  body: { color: '#605F60', fontSize: 15 },
  accent: { color: '#984A2D', fontSize: 14, fontFamily: TYPOGRAPHY.families.semibold },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  line: { height: 4, borderRadius: 3, flex: 1, backgroundColor: '#E8E1D9' },
  active: { backgroundColor: '#B46440' },
  center: { alignItems: 'center', gap: 12 },
  icon: { padding: 18, backgroundColor: '#F5E5D9', borderRadius: 40 },
  card: { backgroundColor: '#FFFEFC', borderWidth: 1, borderColor: '#E6DDD5', borderRadius: 16, padding: 18, gap: 12 },
  button: { backgroundColor: '#AA5634', minHeight: 54, borderRadius: 12 },
  receiptActions: { gap: 10 },
  secondary: { backgroundColor: '#FFFEFC', borderColor: '#DFC5B6', borderRadius: 12, minHeight: 48 },
  link: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
});
