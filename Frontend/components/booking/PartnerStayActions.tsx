import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { stayActions, type PartnerAction, type StayLine } from '../../services/stayActions';
import { PartnerActionButton, PartnerLoadState, PartnerNotice, PARTNER_THEME, usePartnerResource, partnerError } from '../dashboard/PartnerWorkspace';
import { LiveField, formatVnd } from '../live/LiveUi';
import { AppText as Text } from '../ui/AppText';
import { useAppNotice } from '../ui/AppNotice';
import { stayLabels } from './StayActions';

const labels = { IN: 'Nhận phòng', OUT: 'Trả phòng', ABSENT: 'Đánh dấu không đến', INCIDENT: 'Hủy do sự cố' };

export function PartnerStayActions({ bookingId, token, changed }: { bookingId: string; token: string; changed: () => void }) {
  const load = useCallback((auth: string) => stayActions(bookingId, auth).rooms(), [bookingId]);
  const resource = usePartnerResource(token, load);
  const [choice, choose] = useState<{ line: StayLine; action: PartnerAction }>();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const notify = useAppNotice();

  async function submit() {
    if (!choice || busy) return;
    setBusy(true); fail('');
    try {
      await stayActions(bookingId, token).act(choice.line.detailId, choice.action, note.trim() || undefined);
      notify('Đã cập nhật trạng thái phòng.');
      choose(undefined); setNote(''); resource.refresh(); changed();
    } catch (e) {
      fail(partnerError(e, 'Không thể cập nhật phòng. Vui lòng kiểm tra lại.'));
      choose(undefined); resource.refresh();
    } finally { setBusy(false); }
  }

  return <View style={{ gap: 10 }}>
    <PartnerNotice text="Giờ Việt Nam · Nhận phòng từ 14:00, trả phòng chậm nhất 12:00 ngày trả. Ghi nhận khách không đến từ 22:00 ngày nhận." />
    <PartnerLoadState {...resource} retry={resource.refresh} />
    {!!error && <PartnerNotice text={error} tone="danger" />}
    {resource.data?.changing && <PartnerNotice text="Đang xử lý yêu cầu đổi phòng." tone="warning" />}
    {resource.data?.rooms.map((line, index) => <View key={line.detailId} style={{ gap: 8 }}>
      <Text selectable style={{ color: PARTNER_THEME.ink }}>{index + 1}. {line.name} · {line.checkIn} → {line.checkOut} · {stayLabels[line.status]}</Text>
      {choice?.line.detailId === line.detailId ? <>
        {choice.action === 'INCIDENT' && <>
          <PartnerNotice tone="warning" text={'Hoàn toàn bộ ' + formatVnd(line.amount) + ' cho phòng này. Khách và quản trị viên sẽ nhận được lý do.'} />
          <LiveField light label="Lý do sự cố" value={note} onChangeText={setNote} maxLength={500} editable={!busy} />
        </>}
        <PartnerActionButton title={'Xác nhận · ' + labels[choice.action]} onPress={() => void submit()}
          disabled={busy || (choice.action === 'INCIDENT' && !note.trim())} />
        <PartnerActionButton variant="secondary" title="Quay lại" disabled={busy} onPress={() => choose(undefined)} />
      </> : !choice && line.actions.map(action => action !== 'CANCEL' && <PartnerActionButton key={action}
        variant="secondary" title={labels[action]} disabled={busy || resource.refreshing || !!resource.error}
        onPress={() => { choose({ line, action }); fail(''); setNote(''); }} />)}
    </View>)}
    <PartnerActionButton variant="secondary" title="Cập nhật giờ và trạng thái" disabled={busy}
      onPress={() => { choose(undefined); resource.refresh(); }} />
  </View>;
}
