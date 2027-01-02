import type { RoomCalendarDay, RoomCalendarRange } from '../../services/api';
import { addTravelDays, todayInHoChiMinh, travelNights } from '../../utils/frontendState.ts';

export function initialCalendarRange(): RoomCalendarRange {
  const from = todayInHoChiMinh();
  return { from, until: addTravelDays(from, 7) };
}

export function validCalendarRange({ from, until }: RoomCalendarRange, today = todayInHoChiMinh()) {
  const nights = travelNights(from, until);
  return from >= today && nights >= 1 && nights <= 62;
}

export function completeCalendar(days: RoomCalendarDay[], { from, until }: RoomCalendarRange) {
  return days.length > 0 && days.length === travelNights(from, until)
    && days.every((day, index) => day.date === addTravelDays(from, index));
}

export function checkedCalendar(rows: RoomCalendarDay[], range: RoomCalendarRange) {
  const validRate = (rate: number) => Number.isSafeInteger(rate) && rate > 0;
  if (!Array.isArray(rows) || !rows.every(day => day && typeof day.date === 'string'
    && ['OPEN', 'BLOCKED', 'EXTERNAL', 'RESERVED'].includes(day.state)
    && validRate(day.basePrice) && validRate(day.price)
    && day.price === (day.customPrice ?? day.basePrice))) return null;
  const days = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  return completeCalendar(days, range) ? days : null;
}

export type PriceDraft = { mode: 'custom' | 'reset'; amount: string; weekendsOnly: boolean };

export function calendarPricing(days: RoomCalendarDay[], { mode, amount, weekendsOnly }: PriceDraft) {
  const targets = weekendsOnly ? days.filter(day => {
    const weekday = new Date(day.date).getUTCDay();
    return weekday === 6 || weekday === 0;
  }) : days;
  const value = Number(amount);
  const valid = /^\d+$/.test(amount) && value > 0 && value <= 1_000_000_000;
  // Only an explicit reset can send null. Invalid input must never clear a rate.
  const price = mode === 'reset' ? null : valid ? value : undefined;
  const changed = price !== undefined && targets.some(day => (day.customPrice ?? null) !== price);
  return { price, count: targets.length, changed };
}
