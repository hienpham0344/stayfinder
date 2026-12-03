import type { ManagementAccommodation } from '../../services/api';

export type PropertyEditDetail = { accommodation: ManagementAccommodation; imageUrls: string[]; featureIds: string[] };
export type PropertyForm = { name: string; address: string; description: string; price: string; typeId: string; image: string };

export function propertyWrite(form: PropertyForm, detail: PropertyEditDetail | null) {
  const cover = form.image.trim();
  return {
    name: form.name.trim(), address: form.address.trim(), description: form.description.trim() || null,
    typeId: form.typeId, basePrice: Number(form.price),
    imageUrls: [...(cover ? [cover] : []), ...(detail?.imageUrls.slice(1) ?? [])],
    featureIds: detail?.featureIds ?? [], latitude: detail?.accommodation.latitude ?? null,
    longitude: detail?.accommodation.longitude ?? null,
    ...(detail ? { version: detail.accommodation.version } : {}),
  };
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
