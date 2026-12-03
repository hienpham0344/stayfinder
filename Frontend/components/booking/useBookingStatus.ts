import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ApiError, stayApi, type ApiBooking, type ApiPayment } from '../../services/api';
import { reservationStatus } from '../../utils/liveCheckout';

const POLL_INTERVAL_MS = 5000;

export function useBookingStatus(id: string, token: string, withPayment: boolean) {
  const [booking, setBooking] = useState<ApiBooking | null>(null);
  const [payment, setPayment] = useState<ApiPayment | null>(null);
  const [checkedPayment, setCheckedPayment] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => {
    setError('');
    setCheckedPayment(false);
    setRevision((value) => value + 1);
  }, []);

  useFocusEffect(useCallback(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    setCheckedPayment(false);
    setNow(Date.now());
    async function check() {
      let repeat = true;
      try {
        const current = await stayApi.booking(id, token);
        if (!active) return;
        if (current.id !== id) throw new Error('Mã đơn trả về không khớp.');
        setBooking(current);
        setNow(Date.now());
        repeat = current.status === 'PENDING';
        if (withPayment && reservationStatus(current, Date.now()) === 'PENDING') {
          let pending: ApiPayment | null;
          try {
            pending = await stayApi.getPendingBookingPayment(id, token);
          } catch (failure) {
            if (!(failure instanceof ApiError && failure.code === 'PAYMENT_NOT_FOUND')) throw failure;
            pending = null;
          }
          if (!active) return;
          setPayment(pending);
          setCheckedPayment(true);
        } else {
          setPayment(null);
          setCheckedPayment(false);
        }
        setError('');
      } catch (failure) {
        if (!active) return;
        setError(failure instanceof Error ? failure.message : 'Không thể kiểm tra trạng thái đơn.');
        setPayment(null);
        setCheckedPayment(false);
        if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
          setBooking(null);
          repeat = false;
        }
      } finally {
        // The local hold deadline hides transfer instructions. Only the backend settles the booking.
        if (active && repeat) timer = setTimeout(() => void check(), POLL_INTERVAL_MS);
      }
    }
    void check();
    return () => { active = false; clearTimeout(timer); };
  }, [id, token, withPayment, revision]));

  useEffect(() => {
    if (booking?.status !== 'PENDING' || !booking.expiresAt) return;
    const remaining = Date.parse(booking.expiresAt) - Date.now();
    if (!Number.isFinite(remaining)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [booking?.status, booking?.expiresAt]);

  return { booking, payment, checkedPayment, error, refresh, now };
}
