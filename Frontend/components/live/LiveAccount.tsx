import React, { useCallback, useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { COLORS, TYPOGRAPHY } from '../../constants/tokens';
import { useLiveState } from '../../state/LiveState';
import { useAppNotice } from '../ui/AppNotice';
import { LoadingSkeleton, RefreshStatus } from '../ui/AsyncFeedback';
import { useSessionResource } from '../dashboard/useSessionResource';
import { useCatalogPages } from '../room/useCatalogPages';
import { LiveButton, LiveMessage, LiveScreen } from './LiveUi';
import { ApiRewardCatalog, stayApi } from '../../services/api';

import { AuthExperience } from '../auth/AuthDemoExperience';
import { ProfilePanel } from '../profile/ProfileExperience';
import { afterSignIn } from '../auth/accountRoute';

export function LiveAuthScreen() {
  const { returnTo, resume } = useLocalSearchParams<{ returnTo?: string; resume?: string }>();
  const { login, resumeBooking } = useLiveState();
  const pending = useRef<AbortController | null>(null);
  useFocusEffect(useCallback(() => {
    return () => { pending.current?.abort(); };
  }, []));
  const authenticate = useCallback(async (mode: 'create' | 'login', name: string, email: string, password: string) => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    try {
      if (mode === 'create') {
        await stayApi.register(name, email, password);
        return;
      }
      const account = await login(email, password, request.signal);
      if (!request.signal.aborted) {
        const destination = resume === '1' ? resumeBooking(account) : returnTo;
        router.replace(destination === '/search' ? '/search' : afterSignIn(destination, account.role) as never);
      }
    } catch (failure) {
      if (!request.signal.aborted) throw failure;
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }, [login, returnTo, resume, resumeBooking]);
  return <AuthExperience authenticate={authenticate} />;
}

export function LiveProfileScreen() {
  const { token, user, logout, updateProfile, changePassword, refreshProfile } = useLiveState();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  useFocusEffect(useCallback(() => {
    let current = true;
    setError('');
    setRefreshing(Boolean(token));
    if (token) void refreshProfile().catch((failure) => {
      if (current) setError(failure instanceof Error ? failure.message : "Không thể cập nhật tài khoản.");
    }).finally(() => { if (current) setRefreshing(false); });
    return () => { current = false; };
  }, [token, refreshProfile, retry]));

  if (!user || !token) return <AuthExperience guestProfile />;
  return <ProfilePanel key={user.id} account={{ user, updateProfile, changePassword, logout }} points={user.loyaltyPoints}
    feedback={refreshing ? <RefreshStatus label="Đang cập nhật hồ sơ…" /> : error ? <View><LiveMessage text={error} /><LiveButton title="Tải lại hồ sơ" onPress={() => setRetry((value) => value + 1)} /></View> : undefined}>
  </ProfilePanel>;
}

export function LiveRewardsScreen() {
  const { user, token } = useLiveState();
  return <LiveScreen title="Điểm thưởng" back>
    {token && user ? <AccountRewards key={token} token={token} /> : <LiveMessage text="Đăng nhập để xem và đổi điểm thưởng." />}
  </LiveScreen>;
}

function AccountRewards({ token }: { token: string }) {
  const account = useSessionResource(token, stayApi.rewardAccount);
  const loadCatalog = useCallback((page: number) => stayApi.rewardCatalog(token, page), [token]);
  const catalog = useCatalogPages(token, loadCatalog);
  const [error, setError] = useState('');
  const notify = useAppNotice();
  const [busy, setBusy] = useState(false);
  const retryKeys = useRef<Record<string, string>>({});
  const session = useRef(0);
  useEffect(() => () => { session.current += 1; }, []);

  const canRedeem = (item: ApiRewardCatalog) => !busy && catalog.verified && !account.refreshing
    && !account.error && account.data !== undefined && account.data.points >= item.pointsCost;
  const redeem = async (item: ApiRewardCatalog) => {
    if (!canRedeem(item)) return;
    const currentSession = session.current;
    setBusy(true); setError('');
    // These UUIDs identify retries; they are not authentication secrets.
    const key = retryKeys.current[item.id] ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
      const value = Math.floor(Math.random() * 16);
      return (character === 'x' ? value : (value & 3) | 8).toString(16);
    });
    retryKeys.current[item.id] = key;
    try {
      const voucher = await stayApi.redeemReward(item.id, key, token);
      if (session.current !== currentSession) return;
      delete retryKeys.current[item.id];
      notify(`Đã đổi voucher giảm ${voucher.discountAmount.toLocaleString('vi-VN')} VND, hạn ${new Date(voucher.expiresAt).toLocaleDateString('vi-VN')}.`);
      account.refresh();
    } catch (failure) { if (session.current === currentSession) setError(failure instanceof Error ? failure.message : 'Không thể đổi thưởng.'); }
    finally { if (session.current === currentSession) setBusy(false); }
  };

  return <>
      {account.loading && <LoadingSkeleton label="Đang tải số dư điểm…" variant="compact" />}
      {account.data && <Text style={styles.name}>{account.data.points} điểm</Text>}
      {account.refreshing && <RefreshStatus label="Đang cập nhật số dư điểm…" />}
      {!!account.error && <><LiveMessage text={account.error} /><LiveButton secondary title="Tải lại số dư" onPress={account.refresh} /></>}
      <LiveMessage text="Điểm được cộng sau khi hoàn tất lưu trú. Voucher áp dụng cho một đơn đặt phòng, theo điều kiện trong danh mục." />
      {!!error && <LiveMessage text={error} />}
      {catalog.loading && !catalog.verified && (catalog.items.length > 0
        ? <RefreshStatus label="Đang cập nhật danh mục phần thưởng…" />
        : <LoadingSkeleton label="Đang tải danh mục phần thưởng…" />)}
      {catalog.verified && !catalog.error && !catalog.more && catalog.items.length === 0 && <Text style={styles.meta}>Chưa có phần thưởng để đổi.</Text>}
      {catalog.items.map((item) => <View key={item.id} style={styles.profile}>
        <Text style={styles.name}>{item.name}</Text>
        <Text style={styles.meta}>{item.pointsCost} điểm · đơn tối thiểu {item.minSpend.toLocaleString('vi-VN')} VND · {item.validityDays} ngày</Text>
        <LiveButton title="Đổi voucher" disabled={!canRedeem(item)} onPress={() => void redeem(item)} />
      </View>)}
      {!!catalog.error && <LiveMessage text={catalog.error} />}
      {catalog.error ? <LiveButton secondary title={catalog.verified ? 'Thử tải tiếp' : 'Tải lại danh mục'} onPress={catalog.loadMore} />
        : catalog.verified && catalog.more && <LiveButton secondary title={catalog.loading ? 'Đang tải…' : 'Xem thêm phần thưởng'} disabled={catalog.loading} onPress={catalog.loadMore} />}
  </>;
}

const styles = StyleSheet.create({
  profile: { backgroundColor: COLORS.bgSurface, borderRadius: 12, padding: 16, gap: 8, marginBottom: 16 },
  name: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.bold, fontSize: 22 },
  meta: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 15 },
});
