import type { ApiRewardVoucher } from '../services/api';

export type VoucherWalletSnapshot = {
  items: ApiRewardVoucher[];
  verified: boolean;
  more: boolean;
  error?: string;
};

export function isAvailableVoucher(voucher: ApiRewardVoucher, now = Date.now()): boolean {
  if (!(Date.parse(voucher.expiresAt) > now)) return false;
  if (voucher.status === 'AVAILABLE') return true;
  if (voucher.status === 'RESERVED' && voucher.reservedUntil) {
    const reservedUntilMs = Date.parse(voucher.reservedUntil);
    return Number.isFinite(reservedUntilMs) && reservedUntilMs <= now;
  }
  return false;
}

export function reconcileSelectedVoucher(
  selected: ApiRewardVoucher | null,
  wallet: VoucherWalletSnapshot,
  now = Date.now(),
): ApiRewardVoucher | null {
  if (!selected) return null;
  const fresh = wallet.items.find((item) => item.id === selected.id);
  if (fresh) return isAvailableVoucher(fresh, now) ? fresh : null;
  if (!isAvailableVoucher(selected, now)) return null;
  if (wallet.verified && !wallet.more && !wallet.error) return null;
  return selected;
}

export function visibleCheckoutVouchers(
  selected: ApiRewardVoucher | null,
  wallet: VoucherWalletSnapshot,
  now = Date.now(),
): ApiRewardVoucher[] {
  const available = wallet.items.filter((voucher) => isAvailableVoucher(voucher, now));
  const active = reconcileSelectedVoucher(selected, wallet, now);
  if (!active || available.some((voucher) => voucher.id === active.id)) return available;
  return [active, ...available];
}

export function toggleVoucherSelection(
  selected: ApiRewardVoucher | null,
  voucher: ApiRewardVoucher,
  now = Date.now(),
): ApiRewardVoucher | null {
  if (selected?.id === voucher.id) return null;
  return isAvailableVoucher(voucher, now) ? voucher : null;
}
