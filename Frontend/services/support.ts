import { apiRequest } from './api.ts';

export const kinds = { HELP: 'Trợ giúp', DISPUTE: 'Tranh chấp', REVIEW: 'Đánh giá', PROPERTY: 'Chỗ nghỉ' };
export const statuses = { OPEN: 'Đang mở', IN_PROGRESS: 'Đang xử lý', RESOLVED: 'Đã giải quyết', REJECTED: 'Đã từ chối' };
export type Kind = keyof typeof kinds;
export type Status = keyof typeof statuses;
export type Context = { bookingId?: string; targetId?: string };
export type Ticket = Context & { id: string; kind: Kind; status: Status; subject: string; updatedAt: string };
type Message = { body: string; evidenceUrl?: string };
export type Detail = {
  ticket: Ticket;
  messages: (Message & { id: string; admin: boolean; createdAt: string; status: Status })[];
};
export function initialKind(value?: string): Kind {
  return Object.keys(kinds).find(key => key === value) as Kind | undefined ?? 'HELP';
}
export function validEvidence(value: string) {
  if (!value.trim()) return true;
  try {
    const url = new URL(value.trim());
    return ['https:', 'http:'].includes(url.protocol) && !!url.hostname;
  } catch { return false; }
}
function message({ body, evidenceUrl }: Message) {
  if (!body.trim()) throw new Error('Vui lòng nhập nội dung.');
  if (!validEvidence(evidenceUrl ?? '')) throw new Error('Liên kết minh chứng không hợp lệ.');
  return { body: body.trim(), evidenceUrl: evidenceUrl?.trim() || undefined };
}

const root = '/api/support/cases';
const path = (id: string) => root + '/' + encodeURIComponent(id);
export function supportApi(token: string, admin: boolean) {
  return {
    list: (page: number) => apiRequest<Ticket[]>(root + '?page=' + page, { token }),
    detail: (id: string) => apiRequest<Detail>(path(id), { token }),
    async create(input: Context & Message & { kind: Kind; subject: string }) {
      const { kind, subject, bookingId, targetId } = input;
      if (!subject.trim()) throw new Error('Vui lòng nhập tiêu đề.');
      return apiRequest<Detail>(root, { token, method: 'POST', body: {
        kind, subject: subject.trim(), bookingId: bookingId?.trim() || undefined,
        targetId: targetId?.trim() || undefined, ...message(input),
      } });
    },
    async reply(id: string, input: Message, status?: Status) {
      return apiRequest<Detail>(path(id) + '/messages', {
        token, method: 'POST', body: { ...message(input), status: admin ? status : undefined },
      });
    },
  };
}
export type SupportApi = ReturnType<typeof supportApi>;
