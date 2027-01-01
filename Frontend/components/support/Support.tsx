import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { COLORS as c } from '../../constants/tokens';
import { Context, Detail, initialKind, Kind, kinds, Status, statuses, supportApi, SupportApi, Ticket, validEvidence } from '../../services/support';

type Route = Context & { kind?: string; caseId?: string };
type Props = { route: Route; admin: boolean; token: string; close: () => void };
type Screen = { mode: 'list' } | { mode: 'new' } | { mode: 'chat'; id: string; detail?: Detail };
const date = (value: string) => new Date(value).toLocaleString('vi-VN');

function Button({ label, action, active = false, disabled = false }: {
  label: string; action: () => void; active?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
    onPress={action} style={({ pressed }) => [s.button, active && { backgroundColor: c.primary }, (disabled || pressed) && { opacity: 0.5 }]}>
    <Text style={[s.text, active && { color: c.onPrimary }]}>{label}</Text>
  </Pressable>;
}

function Summary({ ticket }: { ticket: Ticket }) {
  return <>
    <Text style={s.accent}>{kinds[ticket.kind]} · {statuses[ticket.status]}</Text>
    <Text style={s.subject}>{ticket.subject}</Text>
    {!!ticket.bookingId && <Text selectable style={s.meta}>Đặt phòng · {ticket.bookingId}</Text>}
    {!!ticket.targetId && <Text selectable style={s.meta}>Đối tượng · {ticket.targetId}</Text>}
    <Text style={s.meta}>{date(ticket.updatedAt)}</Text>
  </>;
}

function useLoad<T>(load: () => Promise<T>, initial?: T) {
  const [data, setData] = useState(initial);
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(!initial);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (initial && !retry) return;
    let current = true;
    load().then(result => { if (current) setData(result); })
      .catch(() => { if (current) setFailed(true); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [load, retry, initial]);
  const refresh = () => { setFailed(false); setLoading(true); setRetry(n => n + 1); };
  const feedback = loading ? <ActivityIndicator /> : failed ? <View style={s.row}>
    <Text style={s.error}>Không tải được dữ liệu.</Text><Button label="Thử lại" action={refresh} />
  </View> : null;
  return { data, setData, loading, feedback, refresh, failed };
}

export function Support({ route, token, admin, close }: Props) {
  const api = useMemo(() => supportApi(token, admin), [token, admin]);
  const [page, setPage] = useState(0);
  const [screen, open] = useState<Screen>(route.caseId ? { mode: 'chat', id: route.caseId }
    : route.kind || route.bookingId || route.targetId ? { mode: 'new' } : { mode: 'list' });
  const list = screen.mode === 'list';
  const title = admin ? 'Hàng đợi hỗ trợ' : 'Yêu cầu của tôi';
  return <View style={s.frame}>
    <View style={s.row}>
      <Button label={list ? 'Đóng' : '‹ Danh sách'} action={list ? close : () => open({ mode: 'list' })} />
      <Text style={s.title}>{list ? title : screen.mode === 'new' ? 'Tạo yêu cầu' : 'Trao đổi'}</Text>
    </View>
    {screen.mode === 'list'
      ? <History key={page} {...{ api, page, setPage, open }} />
      : <Thread key={screen.mode} {...{ route, api, admin }} chat={screen.mode === 'chat' ? screen : undefined}
          created={detail => { setPage(0); open({ mode: 'chat', id: detail.ticket.id, detail }); }} />}
  </View>;
}

function History({ api, page, setPage, open }: {
  api: SupportApi; page: number; setPage: (page: number) => void; open: (screen: Screen) => void;
}) {
  const load = useMemo(() => () => api.list(page), [api, page]);
  const { data, feedback, loading, refresh } = useLoad(load);
  return <ScrollView contentContainerStyle={s.content}>
    <View style={s.row}>
      <Button active label="+ Tạo yêu cầu" action={() => open({ mode: 'new' })} />
      <Button label="Làm mới" disabled={loading} action={refresh} />
    </View>
    {feedback}
    {data?.length === 0 && <Text style={s.meta}>{page ? 'Không còn yêu cầu.' : 'Chưa có yêu cầu hỗ trợ.'}</Text>}
    {data?.map(ticket => <Pressable accessibilityRole="button" key={ticket.id} style={s.card}
      onPress={() => open({ mode: 'chat', id: ticket.id })}><Summary ticket={ticket} /></Pressable>)}
    <View style={s.row}>
      {!!page && <Button label="Trang trước" action={() => setPage(page - 1)} />}
      <Text style={s.meta}>Trang {page + 1}</Text>
      {data?.length === 20 && <Button label="Trang sau" action={() => setPage(page + 1)} />}
    </View>
  </ScrollView>;
}

function Thread({ api, route, admin, chat, created }: {
  api: SupportApi; route: Route; admin: boolean; chat?: { id: string; detail?: Detail }; created: (detail: Detail) => void;
}) {
  const load = useMemo(() => () => chat ? api.detail(chat.id) : Promise.resolve(undefined), [api, chat]);
  const { data, setData, loading, feedback, refresh, failed } = useLoad(load, chat?.detail);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [kind, select] = useState<Kind>(initialKind(route.kind));
  const [status, decide] = useState<Status>();
  const [subject, subjectChanged] = useState('');
  const [bookingId, bookingChanged] = useState(route.bookingId ?? '');
  const [targetId, targetChanged] = useState(route.targetId ?? '');
  const [body, bodyChanged] = useState('');
  const [url, urlChanged] = useState('');
  const [sending, sendingChanged] = useState(false);
  const [error, showError] = useState('');
  const locked = useRef(false);
  const invalid = !validEvidence(url);
  async function send() {
    if (locked.current) return;
    locked.current = true;
    sendingChanged(true);
    showError('');
    try {
      const message = { body, evidenceUrl: url };
      if (!chat) {
        created(await api.create({ kind, subject, bookingId, targetId: kind==='REVIEW'||kind==='PROPERTY'?targetId:undefined, ...message }));
        return;
      }
      setData(await api.reply(chat.id, message, status));
      decide(undefined);
      bodyChanged('');
      urlChanged('');
      requestAnimationFrame(() => scroll.current?.scrollToEnd());
    } catch {
      showError('Không thể xác nhận đã gửi. Kiểm tra kết nối và lịch sử yêu cầu trước khi gửi lại.');
    } finally {
      locked.current = false;
      sendingChanged(false);
    }
  }
  const field = (label: string, value: string, change: (v: string) => void, multiline = false) =>
    <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={c.textPlaceholder}
      editable={!sending} style={[s.input, multiline && s.body]} value={value} onChangeText={change} multiline={multiline} />;
  return <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
    {chat ? <>
      {feedback}
      {data && <>
        <View style={s.card}>
          <Summary ticket={data.ticket} />
          {!failed && <Button label="Làm mới" disabled={loading || sending} action={() => { decide(undefined); refresh(); }} />}
        </View>
        {data.messages.map(m => <View key={m.id} style={[s.card, m.admin === admin ? s.mine : s.other]}>
          <Text style={s.accent}>{m.admin ? 'Quản trị viên' : 'Người gửi yêu cầu'} · {statuses[m.status]}</Text>
          <Text selectable style={s.text}>{m.body}</Text>
          {!!m.evidenceUrl && <Text selectable style={s.accent}>{m.evidenceUrl}</Text>}
          <Text style={s.meta}>{date(m.createdAt)}</Text>
        </View>)}
        {admin && <>
          <Text style={s.subject}>Trạng thái sau khi gửi</Text>
          <View style={s.row}>
            <Button label="Giữ nguyên" active={!status} disabled={sending || loading} action={() => decide(undefined)} />
            {(Object.keys(statuses) as Status[]).map(key => <Button key={key} active={status === key}
              disabled={sending || loading} label={statuses[key]} action={() => decide(key)} />)}
          </View>
        </>}
      </>}
    </> : <>
      <Text style={s.subject}>Bạn cần hỗ trợ về vấn đề gì?</Text>
      <View style={s.row}>
        {(Object.keys(kinds) as Kind[]).map(key => <Button key={key} active={kind === key}
          disabled={sending} label={kinds[key]} action={() => select(key)} />)}
      </View>
      {field('Tiêu đề', subject, subjectChanged)}
      {field(kind==='DISPUTE'?'Mã đặt phòng (bắt buộc)':'Mã đặt phòng (tùy chọn)', bookingId, bookingChanged)}
      {(kind==='REVIEW'||kind==='PROPERTY') && field(kind==='REVIEW'?'Mã đánh giá':'Mã chỗ nghỉ', targetId, targetChanged)}
    </>}
    {chat && data && !admin && ['RESOLVED','REJECTED'].includes(data.ticket.status)
      ? <Text style={s.meta}>Yêu cầu đã đóng. Bạn có thể tạo yêu cầu mới nếu cần hỗ trợ thêm.</Text>
      : (!chat || data) && <>
      {field(chat ? 'Nhập phản hồi' : 'Mô tả vấn đề', body, bodyChanged, true)}
      {field('Liên kết minh chứng (tùy chọn)', url, urlChanged)}
      {invalid && <Text style={s.error}>Nhập liên kết HTTP hoặc HTTPS hợp lệ.</Text>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <Button active disabled={sending || loading || failed || invalid || !body.trim() || (!chat && (!subject.trim()
        || (kind==='DISPUTE' && !bookingId.trim()) || ((kind==='REVIEW'||kind==='PROPERTY') && !targetId.trim())))}
        label={sending ? 'Đang gửi…' : status ? 'Gửi và cập nhật · ' + statuses[status] : chat ? 'Gửi phản hồi' : 'Gửi yêu cầu'} action={send} />
    </>}
  </ScrollView>;
}

const s = StyleSheet.create({
  frame: { flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 12 },
  content: { gap: 14, paddingVertical: 20, paddingBottom: 48 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  title: { color: c.textPrimary, fontSize: 22, fontWeight: '700', flexShrink: 1 },
  subject: { color: c.textPrimary, fontSize: 18, fontWeight: '600' },
  text: { color: c.textPrimary, fontSize: 16, lineHeight: 23 },
  meta: { color: c.textMuted, fontSize: 14 },
  accent: { color: c.primaryMuted, fontWeight: '600' },
  error: { color: c.error },
  card: { backgroundColor: c.bgCard, padding: 16, borderRadius: 16, gap: 8 },
  mine: { alignSelf: 'flex-end', maxWidth: '90%', backgroundColor: c.primarySoft },
  other: { alignSelf: 'flex-start', maxWidth: '90%' },
  button: { borderRadius: 14, minHeight: 46, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, borderWidth: 1, borderColor: c.borderControl },
  input: { color: c.textPrimary, fontSize: 16, borderRadius: 12, padding: 13, minHeight: 48, borderWidth: 1, borderColor: c.borderControl },
  body: { minHeight: 110, textAlignVertical: 'top' },
});
