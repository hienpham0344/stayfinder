import { useCallback, useRef, useState } from 'react';
import { ApiError, RoomAvailability, RoomCalendarDay, RoomCalendarRange, stayApi } from '../../services/api';
import { usePartnerResource, partnerError } from '../dashboard/PartnerWorkspace';
import { calendarPricing, checkedCalendar, initialCalendarRange, PriceDraft, validCalendarRange } from './roomCalendar';

const initialPrice: PriceDraft = { mode: 'custom', amount: '', weekendsOnly: false };
type Operation = 'availability' | 'prices';

function calendarError(error: unknown) {
  if (error instanceof ApiError && error.status === 404) return 'Không tìm thấy phòng.';
  return partnerError(error, 'Không thể kết nối. Vui lòng thử lại.');
}

export function useRoomCalendar(roomId: string, token: string) {
  const [draft, setDraft] = useState(initialCalendarRange);
  const [range, setRange] = useState<RoomCalendarRange | null>(draft);
  const [saved, setSaved] = useState<{ days: RoomCalendarDay[]; operation?: Operation } | null>(null);
  const [priceDraft, setPriceDraft] = useState(initialPrice);
  const [priceError, setPriceError] = useState('');
  const [state, setState] = useState<RoomAvailability | ''>('');
  const [error, setError] = useState('');
  const [operation, setOperation] = useState<Operation | null>(null);
  const saving = operation !== null;
  const pending = useRef(false);

  const load = useCallback(async (session: string) => {
    if (!range || !validCalendarRange(range)) throw new Error('Chọn lại khoảng ngày hợp lệ.');
    try {
      return checkedCalendar(await stayApi.partnerRoomCalendar(roomId, range, session), range) ?? [];
    } catch (failure) {
      throw new Error(calendarError(failure));
    }
  }, [roomId, range]);
  const resource = usePartnerResource(range ? token : null, load);
  const days = saved?.days ?? resource.data ?? [];
  const ready = !!range && !resource.loading && !resource.refreshing && !resource.error;
  const complete = ready && days.length > 0;
  const reserved = days.some(day => day.state === 'RESERVED');
  const canSave = complete && !reserved && !saving && !!state && days.some(day => day.state !== state);
  const pricing = calendarPricing(days, priceDraft);
  const canSavePrices = complete && !saving && pricing.changed;

  function editPrice(next: PriceDraft) {
    if (saved?.operation === 'prices') setSaved({ days: saved.days });
    setPriceDraft(next);
    setPriceError('');
  }

  function edit(next: RoomCalendarRange) {
    if (pending.current) return;
    setDraft(next);
    editPrice(initialPrice);
    setRange(null);
    setSaved(null);
    setError('');
    setState('');
  }

  function reload() {
    if (pending.current) return;
    editPrice(initialPrice);
    setSaved(null);
    setState('');
    if (!validCalendarRange(draft)) {
      setRange(null);
      setError('Nhập ngày theo YYYY-MM-DD, từ hôm nay theo giờ Việt Nam, trong 1 đến 62 đêm.');
      return;
    }
    setError('');
    setRange({ ...draft });
  }

  async function submit(kind: Operation) {
    if (!range || pending.current) return;
    let update: () => Promise<RoomCalendarDay[]>;
    if (kind === 'prices') {
      const { price } = pricing;
      if (!canSavePrices || price === undefined) return;
      update = () => stayApi.partnerUpdateRoomCalendarPrices(roomId, { ...range, price, weekendsOnly: priceDraft.weekendsOnly }, token);
    } else {
      if (!canSave || !state) return;
      update = () => stayApi.partnerUpdateRoomCalendar(roomId, { ...range, state }, token);
    }
    if (!validCalendarRange(range)) return reload();
    pending.current = true;
    setOperation(kind);
    setError('');
    setPriceError('');
    try {
      const updated = checkedCalendar(await update(), range);
      if (!updated) {
        setSaved(null);
        setError('Chưa xác minh được thay đổi. Hãy kiểm tra lịch sau khi tải lại.');
        resource.refresh();
        return;
      }
      setSaved({ days: updated, operation: kind });
      if (kind === 'prices') setPriceDraft({ ...initialPrice, weekendsOnly: priceDraft.weekendsOnly });
      else setState('');
    } catch (failure) {
      setSaved(null);
      resource.refresh();
      if (kind === 'prices') {
        setPriceError(calendarError(failure));
        return;
      }
      setState('');
      setError(failure instanceof ApiError && failure.status === 409
        ? 'Có đêm vừa được đặt. Không có thay đổi nào được lưu. Hãy chọn khoảng ngày khác.'
        : calendarError(failure));
    } finally {
      pending.current = false;
      setOperation(null);
    }
  }

  return {
    draft, edit, reload, days, ready, complete, reserved, state, setState, saving, operation, canSave,
    save: () => submit('availability'), savePrices: () => submit('prices'),
    priceDraft, editPrice, pricing, canSavePrices, priceError,
    loading: resource.loading || resource.refreshing, loadError: resource.error, error, saved: saved?.operation,
  };
}
