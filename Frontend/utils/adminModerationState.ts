import { capPaginationPages } from './frontendState.ts';

const timestampFormatter = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export function formatAdminTimestamp(value: string | null | undefined): string {
  if (!value) return 'Chưa có';
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 'Chưa có' : timestampFormatter.format(parsed);
}

export function updateReasonsById(
  reasonsById: Readonly<Record<string, string>>,
  itemId: string,
  value: string,
): Record<string, string> {
  return { ...reasonsById, [itemId]: value };
}

export function clearReasonById(
  reasonsById: Readonly<Record<string, string>>,
  itemId: string,
): Record<string, string> {
  const next = { ...reasonsById };
  delete next[itemId];
  return next;
}

export function computeAdminPagination(page: number, totalPages: number, pageSize = 20) {
  const cappedTotal = capPaginationPages(totalPages, pageSize);
  return {
    cappedTotal,
    isCapped: totalPages > cappedTotal,
    canPrev: page > 0,
    canNext: page + 1 < cappedTotal,
    displayTotal: Math.max(page + 1, cappedTotal),
  };
}
