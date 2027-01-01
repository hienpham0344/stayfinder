import { apiRequest } from './api';

export const fields = {
  representative: 'Họ tên người đại diện', email: 'Email nhận tài khoản', phone: 'Số điện thoại',
  businessName: 'Tên doanh nghiệp hoặc hộ kinh doanh', taxCode: 'Mã số thuế',
  registrationNumber: 'Số đăng ký kinh doanh', address: 'Địa chỉ cơ sở lưu trú',
  description: 'Tên, loại hình và quy mô chỗ nghỉ',
};
export type Field = keyof typeof fields;
export type Proof = { certificate: string; photo: string };
export type Profile = Record<Field, string>;
export type Receipt = {
  id: string; businessName: string; createdAt: string; reason?: string;
  status: 'PENDING' | 'APPROVED' | 'CHANGES' | 'REJECTED'; form?: Profile;
};
const post = <T,>(path: string, body: unknown) => apiRequest<T>('/api/intake/' + path, { method: 'POST', body });
export const intakeApi = {
  submit: (form: Profile, proof: Proof, token?: string) => post<Receipt>('submit', { ...form, ...proof, token }),
  status: (token: string) => post<Receipt>('status', { token }),
  resend: (email: string) => post<boolean>('resend', { email }),
  activate: (token: string, password: string) => post<boolean>('activate', { token, password }),
  proof: (id: string, token: string) => apiRequest<Proof>('/api/admin/intake/' + id + '/proof', { token }),
  decide: (id: string, token: string, version: number, status: Exclude<Receipt['status'], 'PENDING'>, reason: string) =>
    apiRequest<boolean>('/api/admin/intake/' + id + '/decision', { token, method: 'POST', body: { version, status, reason } }),
};
