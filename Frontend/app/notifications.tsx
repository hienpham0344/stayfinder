import { useCallback, useState } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { LiveScreen, LiveButton, LiveMessage } from '../components/live/LiveUi';
import { AppText as Text } from '../components/ui/AppText';
import { useSessionResource } from '../components/dashboard/useSessionResource';
import { COLORS } from '../constants/tokens';
import { useLiveState } from '../state/LiveState';
import { apiEnabled } from '../services/api';
import { inbox, type Notice } from '../services/inbox';

export default function Notifications() {
  return apiEnabled ? <LiveInbox /> : <LiveScreen back title="Thông báo"><LiveMessage text="Cần kết nối máy chủ để xem thông báo." /></LiveScreen>;
}

function LiveInbox() {
  const {token} = useLiveState();
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback((session:string) => inbox.list(session,page), [page]);
  const list = useSessionResource(token,load);
  async function open(item: Notice) {
    if (!token || busy) return;
    setBusy(true);
    setError('');
    try {
      if (!item.readAt) {
        if (!await inbox.read(token,item.id)) throw Error();
        list.refresh();
      }
      if (item.caseId) router.push({pathname:'/support',params:{caseId:item.caseId}});
    } catch { setError('Chưa cập nhật được thông báo. Vui lòng thử lại.'); }
    finally { setBusy(false); }
  }
  return <LiveScreen back title="Thông báo" refresh={list.refresh}>
    {!token && <LiveMessage text="Đăng nhập để xem thông báo." />}
    {list.loading && <LiveMessage loading text="Đang tải thông báo…" />}
    {!!(error || list.error) && <LiveMessage text={error || list.error!} />}
    {list.data?.length === 0 && <LiveMessage text={page ? 'Bạn đã xem hết thông báo.' : 'Bạn chưa có thông báo nào.'} />}
    {list.data?.map(item => <Pressable accessibilityRole="button" key={item.id} disabled={busy}
        onPress={() => void open(item)} style={[s.card,!item.readAt && s.unread]}>
      <Text style={s.meta}>{item.readAt ? 'Đã đọc' : '● Chưa đọc'} · {new Date(item.createdAt).toLocaleString('vi-VN')}</Text>
      <Text style={s.heading}>{item.title}</Text>
      <Text style={s.body}>{item.body}</Text>
      {!!item.bookingId && <Text selectable style={s.meta}>Mã đơn · {item.bookingId}</Text>}
      {!!item.caseId && <Text style={s.heading}>Mở yêu cầu hỗ trợ ›</Text>}
    </Pressable>)}
    <View style={{gap:10}}>
      {page>0 && <LiveButton secondary title="Mới hơn" onPress={()=>setPage(page-1)} />}
      {list.data?.length===20 && <LiveButton secondary title="Cũ hơn" onPress={()=>setPage(page+1)} />}
      {!!token && <LiveButton title="Trung tâm hỗ trợ" onPress={()=>router.push('/support')} />}
    </View>
  </LiveScreen>;
}
const s=StyleSheet.create({
  card:{backgroundColor:COLORS.bgCard,padding:16,borderRadius:16,gap:8,borderWidth:1,borderColor:COLORS.borderControl},
  unread:{borderColor:COLORS.primary,backgroundColor:COLORS.primarySoft},
  meta:{color:COLORS.textSecondary,fontSize:13,lineHeight:20},
  heading:{color:COLORS.textPrimary,fontWeight:'700',fontSize:16},
  body:{color:COLORS.textSecondary,lineHeight:22},
});
