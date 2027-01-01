import {useCallback,useState} from 'react';
import {View} from 'react-native';
import {router} from 'expo-router';
import {AppText as Text} from '../ui/AppText';
import {LiveButton,LiveMessage} from '../live/LiveUi';
import {useSessionResource} from '../dashboard/useSessionResource';
import {inbox} from '../../services/inbox';
import {COLORS} from '../../constants/tokens';

export function BookingHelp({bookingId,token,contacts}:{bookingId:string;token:string;contacts:boolean}) {
  const [show,toggle]=useState(false);
  const load=useCallback((session:string)=>inbox.contacts(session,bookingId),[bookingId]);
  const result=useSessionResource(show && contacts ? token : null,load);
  return <View style={{gap:8}}>
    {contacts && <LiveButton secondary title={show?'Ẩn liên hệ':'Liên hệ chỗ nghỉ'} onPress={()=>toggle(!show)} />}
    {show && contacts && <>
      {result.loading && <LiveMessage loading text="Đang tải liên hệ…" />}
      {result.error && <LiveButton secondary title="Thử tải lại liên hệ" onPress={result.refresh} />}
      {result.data?.length===0 && <LiveMessage text="Chưa có liên hệ. Bạn có thể nhắn cho Admin." />}
      {result.data?.map((c,i)=><Text selectable key={i} style={{color:COLORS.textPrimary,lineHeight:23}}>
        {[c.name,c.phone,c.email].filter(Boolean).join('\n')}
      </Text>)}
    </>}
    <LiveButton secondary title="Hỗ trợ về đơn này" onPress={()=>router.push({pathname:'/support',params:{bookingId}})} />
  </View>;
}
