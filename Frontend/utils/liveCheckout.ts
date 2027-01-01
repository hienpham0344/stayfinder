import type { ApiBooking, ApiPayment } from '../services/api';

export function holdCountdown(expiresAt: string, now: number) {
  const seconds = Math.ceil((Date.parse(expiresAt) - now) / 1000);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return [Math.floor(seconds / 60), seconds % 60].map((part) => String(part).padStart(2, '0')).join(':');
}

export function reservationStatus(booking: Pick<ApiBooking, 'status' | 'expiresAt' | 'cancellationReason'>, now: number) {
  if (booking.status === 'CANCELLED') return booking.cancellationReason === 'EXPIRED' ? 'EXPIRED' : 'CANCELLED';
  if (booking.status !== 'PENDING') return booking.status;
  if (booking.expiresAt !== null && !(Date.parse(booking.expiresAt) > now)) return 'EXPIRED';
  return 'PENDING';
}

export function transferForBooking(booking: ApiBooking, payment: ApiPayment, now: number) {
  return reservationStatus(booking, now) === 'PENDING'
    && payment.bookingId === booking.id && payment.status === 'PENDING'
    && Number.isSafeInteger(payment.amount) && payment.amount > 0 && payment.amount === booking.totalPrice
    && !!payment.receivingAccountNumber?.trim() && !!payment.paymentCode?.trim();
}

export function bookingPath(page: 'checkout' | 'confirmation', bookingId?: string) {
  return '/booking/' + page + (bookingId ? '?bookingId=' + encodeURIComponent(bookingId) : '');
}

export const DEFAULT_SEPAY_SIMULATOR_PORT = 49518;
const loopbackHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function isLoopbackHostname(hostname: string): boolean {
  return loopbackHosts.has(hostname.trim().toLowerCase());
}

export function isPrivateOrDevHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (isLoopbackHostname(host) || host.endsWith('.local')) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  const m172 = /^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host);
  return Boolean(m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31);
}

export function resolveSepaySimulatorUrl(
  apiBaseUrl: string,
  explicitSimulatorUrl = process.env.EXPO_PUBLIC_SEPAY_SIMULATOR_URL,
): string | null {
  if (typeof explicitSimulatorUrl === 'string' && explicitSimulatorUrl.trim()) {
    try {
      const parsed = new URL(explicitSimulatorUrl.trim());
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href.replace(/\/+$/, '');
      }
    } catch {
      return null;
    }
  }
  if (typeof apiBaseUrl !== 'string' || !apiBaseUrl.trim()) return null;
  try {
    const parsed = new URL(apiBaseUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!isPrivateOrDevHostname(parsed.hostname)) return null;
    const host = parsed.hostname.includes(':') && !parsed.hostname.startsWith('[') ? `[${parsed.hostname}]` : parsed.hostname;
    return `http://${host}:${DEFAULT_SEPAY_SIMULATOR_PORT}`;
  } catch {
    return null;
  }
}

export function isSimulatorLoopbackOnNative(simulatorUrl: string | null, platformOs: string): boolean {
  if (!simulatorUrl || platformOs === 'web') return false;
  try {
    return isLoopbackHostname(new URL(simulatorUrl).hostname);
  } catch {
    return false;
  }
}

export function shouldShowSepaySandboxHelper(
  apiBaseUrl: string,
  isDev = false,
  explicitSimulatorUrl = process.env.EXPO_PUBLIC_SEPAY_SIMULATOR_URL,
): boolean {
  const url = resolveSepaySimulatorUrl(apiBaseUrl, explicitSimulatorUrl);
  return url !== null || (isDev && (!apiBaseUrl || !apiBaseUrl.trim()));
}
