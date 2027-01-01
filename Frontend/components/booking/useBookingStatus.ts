import { useCallback, useEffect, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ApiError, stayApi, type ApiBooking, type ApiPayment } from '../../services/api';
import { reservationStatus } from '../../utils/liveCheckout';

const POLL_INTERVAL_MS = 5000;

export function shouldContinueBookingPoll(
  status: string,
  expiresAt: string | null,
  checkStartedAt: number,
  postExpiryChecked: boolean,
): { repeat: boolean; nextPostExpiryChecked: boolean; delayMs: number } {
  if (status !== 'PENDING') return { repeat: false, nextPostExpiryChecked: postExpiryChecked, delayMs: POLL_INTERVAL_MS };
  if (!expiresAt) return { repeat: true, nextPostExpiryChecked: postExpiryChecked, delayMs: POLL_INTERVAL_MS };
  const deadlineMs = Date.parse(expiresAt);
  if (!Number.isFinite(deadlineMs)) return { repeat: true, nextPostExpiryChecked: postExpiryChecked, delayMs: POLL_INTERVAL_MS };
  if (checkStartedAt >= deadlineMs) {
    // This check already ran at/after expiry; stop infinite polling.
    return { repeat: false, nextPostExpiryChecked: true, delayMs: POLL_INTERVAL_MS };
  }
  const remaining = deadlineMs - Date.now();
  if (remaining <= 0) {
    if (postExpiryChecked) return { repeat: false, nextPostExpiryChecked: true, delayMs: POLL_INTERVAL_MS };
    return { repeat: true, nextPostExpiryChecked: true, delayMs: 500 };
  }
  return { repeat: true, nextPostExpiryChecked: false, delayMs: Math.min(POLL_INTERVAL_MS, Math.max(500, remaining + 250)) };
}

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
    let foreground = (AppState.currentState ?? 'active') === 'active';
    let inFlight = false;
    let postExpiryChecked = false;
    let keepPolling = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setCheckedPayment(false);
    setNow(Date.now());
    async function check() {
      if (!active || !foreground || inFlight) return;
      inFlight = true;
      const checkStartedAt = Date.now();
      let repeat = true;
      let nextDelay = POLL_INTERVAL_MS;
      try {
        const current = await stayApi.booking(id, token);
        if (!active) return;
        if (current.id !== id) throw new Error('Mã đơn trả về không khớp.');
        setBooking(current);
        setNow(Date.now());
        const decision = shouldContinueBookingPoll(current.status, current.expiresAt, checkStartedAt, postExpiryChecked);
        repeat = decision.repeat;
        postExpiryChecked = decision.nextPostExpiryChecked;
        nextDelay = decision.delayMs;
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
        inFlight = false;
        keepPolling = repeat;
        if (active && foreground && repeat) {
          clearTimeout(timer);
          timer = setTimeout(() => void check(), nextDelay);
        }
      }
    }
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      const nextForeground = nextState === 'active';
      if (nextForeground === foreground) return;
      foreground = nextForeground;
      if (!foreground) {
        clearTimeout(timer);
      } else if (active && keepPolling) {
        clearTimeout(timer);
        setNow(Date.now());
        void check();
      }
    });
    void check();
    return () => { active = false; clearTimeout(timer); sub.remove(); };
  }, [id, token, withPayment, revision]));

  useEffect(() => {
    if (booking?.status !== 'PENDING' || !booking.expiresAt) return;
    const deadline = Date.parse(booking.expiresAt);
    if (!Number.isFinite(deadline)) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (deadline > current) timer = setTimeout(tick, Math.min(1000, deadline - current));
    };
    tick();
    return () => clearTimeout(timer);
  }, [booking?.status, booking?.expiresAt]);

  return { booking, payment, checkedPayment, error, refresh, now };
}
