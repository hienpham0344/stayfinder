import type { ManagementAccommodation, ManagementRoom } from '../../services/api';

export type PropertyEditDetail = { accommodation: ManagementAccommodation; imageUrls: string[]; featureIds: string[] };
export type PropertyForm = {
  name: string;
  address: string;
  description: string;
  price: string;
  typeId: string;
  image: string;
  latitude?: string;
  longitude?: string;
  featureIds?: string[];
};

export function isValidPropertyImageUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  if (trimmed.length > 2000) return false;
  try {
    const parsed = new URL(trimmed);
    if (!parsed.hostname || parsed.username || parsed.password) return false;
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:') {
      const host = parsed.hostname.toLowerCase();
      return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
    }
    return false;
  } catch {
    return false;
  }
}

export function parseOptionalCoordinate(raw: string | undefined, min: number, max: number): { valid: boolean; value: number | null } {
  if (raw === undefined || !raw.trim()) return { valid: true, value: null };
  const num = Number(raw.trim());
  if (!Number.isFinite(num) || num < min || num > max) return { valid: false, value: null };
  return { valid: true, value: num };
}

export function propertyWrite(form: PropertyForm, detail: PropertyEditDetail | null) {
  const cover = form.image.trim();
  const lat = form.latitude !== undefined
    ? parseOptionalCoordinate(form.latitude, -90, 90).value
    : (detail?.accommodation.latitude ?? null);
  const lng = form.longitude !== undefined
    ? parseOptionalCoordinate(form.longitude, -180, 180).value
    : (detail?.accommodation.longitude ?? null);
  const featureIds = form.featureIds !== undefined ? form.featureIds : (detail?.featureIds ?? []);
  return {
    name: form.name.trim(), address: form.address.trim(), description: form.description.trim() || null,
    typeId: form.typeId, basePrice: Number(form.price),
    imageUrls: [...(cover ? [cover] : []), ...(detail?.imageUrls.slice(1) ?? [])],
    featureIds, latitude: lat,
    longitude: lng,
    ...(detail ? { version: detail.accommodation.version } : {}),
  };
}

export function roomStatusDisplay(
  roomStatus: ManagementRoom['status'],
  parentPropertyStatus?: ManagementAccommodation['status'] | null,
): { label: string; tone: 'success' | 'warning' | 'neutral' } {
  if (roomStatus === 'UNAVAILABLE') return { label: 'Tạm đóng', tone: 'neutral' };
  if (roomStatus === 'MAINTENANCE') return { label: 'Bảo trì', tone: 'warning' };
  if (parentPropertyStatus === 'PENDING') return { label: 'Chờ duyệt lại', tone: 'warning' };
  if (parentPropertyStatus === 'INACTIVE') return { label: 'Cơ sở tạm ngừng', tone: 'neutral' };
  return { label: 'Đang mở bán', tone: 'success' };
}

export function validIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}

export function vietnamInstant(value: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})$/.exec(value.trim());
  if (!match || !validIsoDate(match[1]) || Number(match[2]) > 23 || Number(match[3]) > 59) return null;
  return new Date(`${match[1]}T${match[2]}:${match[3]}:00+07:00`).toISOString();
}

export function vietnamDate(now = new Date()): string {
  return new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
