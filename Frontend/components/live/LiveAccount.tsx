import React, { useCallback, useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, TYPOGRAPHY } from '../../constants/tokens';
import { useLiveState } from '../../state/LiveState';
import { LiveButton, LiveField, LiveMessage, LiveScreen } from './LiveUi';
import { ApiRewardAccount, ApiRewardCatalog, ManagementApplication, stayApi } from '../../services/api';

import { AuthExperience } from '../auth/AuthDemoExperience';
import { ProfilePanel } from '../profile/ProfileExperience';
import { afterSignIn } from '../auth/accountRoute';

export function LiveAuthScreen() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const { login, register } = useLiveState();
  const pending = useRef<AbortController | null>(null);
  useFocusEffect(useCallback(() => {
    return () => { pending.current?.abort(); };
  }, []));
  const authenticate = useCallback(async (mode: 'create' | 'login', name: string, email: string, password: string) => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    try {
      const account = mode === 'create' ? await register(name, email, password, request.signal) : await login(email, password, request.signal);
      if (!request.signal.aborted) router.replace(afterSignIn(returnTo, account.role) as never);
    } catch (failure) {
      if (!request.signal.aborted) throw failure;
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }, [login, register, returnTo]);
  return <AuthExperience authenticate={authenticate} />;
}

function PartnerApplicationForm({ token }: { token: string }) {
  const [application, setApplication] = useState<ManagementApplication | null>(null);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [retry, setRetry] = useState(0);
  const [businessName, setBusinessName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setLoaded(false);
    setError('');
    void stayApi.myPartnerApplication(token).then((current) => {
      if (active) { setApplication(current); setLoaded(true); }
    }).catch((failure) => {
      if (active) setError(failure instanceof Error ? failure.message : 'Không thể tải hồ sơ.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, retry]));

  const submit = async () => {
    if (busy || !businessName.trim() || !description.trim()) return;
    setBusy(true);
    setError('');
    try {
      setApplication(await stayApi.submitPartnerApplication({ businessName: businessName.trim(), description: description.trim() }, token));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể gửi hồ sơ.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LiveMessage text="Đang tải hồ sơ đối tác…" loading />;
  return <View style={styles.profile}>
    <Text style={styles.name}>Hồ sơ đối tác</Text>
    {!!error && <LiveMessage text={error} />}
    {!loaded ? <LiveButton secondary title="Tải lại hồ sơ" onPress={() => setRetry(retry + 1)} /> :
      application && application.status !== 'REJECTED' ? <Text style={styles.meta}>
        {application.status === 'APPROVED' ? 'Hồ sơ đã được duyệt. Đăng nhập lại để vào dashboard đối tác.' : 'Hồ sơ đang chờ quản trị viên xét duyệt.'}
      </Text> : <>
        {application?.reason && <Text style={styles.meta}>Lý do từ chối: {application.reason}</Text>}
        <LiveField label="Tên cơ sở kinh doanh" value={businessName} onChangeText={setBusinessName} maxLength={200} />
        <LiveField label="Mô tả hoạt động lưu trú" value={description} onChangeText={setDescription} maxLength={2000} />
        <LiveButton title={busy ? 'Đang gửi…' : 'Gửi hồ sơ đối tác'}
          disabled={busy || !businessName.trim() || !description.trim()} onPress={() => void submit()} />
      </>}
  </View>;
}

export function LiveProfileScreen() {
  const { token, user, logout, updateProfile, changePassword, refreshProfile } = useLiveState();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useFocusEffect(useCallback(() => {
    let current = true;
    setError('');
    if (token) void refreshProfile().catch((failure) => {
      if (current) setError(failure instanceof Error ? failure.message : 'Unable to refresh your account.');
    });
    return () => { current = false; };
  }, [token, refreshProfile, retry]));

  if (!user || !token) return <AuthExperience guestProfile />;
  return <ProfilePanel key={user.id} account={{ user, updateProfile, changePassword, logout }} points={user.loyaltyPoints}
    feedback={error ? <View><LiveMessage text={error} /><LiveButton title="Retry profile" onPress={() => setRetry((value) => value + 1)} /></View> : undefined}>
    {user.role === 'CUSTOMER' && <PartnerApplicationForm key={user.id} token={token} />}
  </ProfilePanel>;
}

export function LiveRewardsScreen() {
  const { user, token } = useLiveState();
  return <LiveScreen title="Điểm thưởng" back>
    {token && user ? <AccountRewards key={user.id} token={token} /> : <LiveMessage text="Đăng nhập để xem và đổi điểm thưởng." />}
  </LiveScreen>;
}

function AccountRewards({ token }: { token: string }) {
  const [account, setAccount] = useState<ApiRewardAccount | null>(null);
  const [catalog, setCatalog] = useState<ApiRewardCatalog[]>([]);
  const [catalogPage, setCatalogPage] = useState({ number: 0, hasMore: false, loading: false });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const retryKeys = useRef<Record<string, string>>({});
  const session = useRef(0);

  useEffect(() => {
    const current = ++session.current;
    void Promise.all([stayApi.rewardAccount(token), stayApi.rewardCatalog(token)]).then(([balance, rewards]) => {
      if (session.current === current) {
        setAccount(balance); setCatalog(rewards.content);
        setCatalogPage({ number: rewards.number, hasMore: !rewards.last && rewards.number + 1 < rewards.totalPages, loading: false });
      }
    }).catch((failure) => { if (session.current === current) setError(failure instanceof Error ? failure.message : 'Không thể tải điểm thưởng.'); });
    return () => { session.current += 1; };
  }, [token]);

  const loadMoreCatalog = () => {
    if (catalogPage.loading || !catalogPage.hasMore) return;
    const currentSession = session.current;
    setCatalogPage((current) => ({ ...current, loading: true }));
    void stayApi.rewardCatalog(token, catalogPage.number + 1).then((page) => {
      if (session.current !== currentSession) return;
      setCatalog((current) => [...current, ...page.content.filter((item) => !current.some((old) => old.id === item.id))]);
      setCatalogPage({ number: page.number, hasMore: !page.last && page.number + 1 < page.totalPages, loading: false });
    }).catch((failure) => {
      if (session.current !== currentSession) return;
      setError(failure instanceof Error ? failure.message : 'Không thể tải thêm phần thưởng.');
      setCatalogPage((current) => ({ ...current, loading: false }));
    });
  };

  const redeem = async (item: ApiRewardCatalog) => {
    if (busy) return;
    const currentSession = session.current;
    setBusy(true); setError(''); setMessage('');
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
      setAccount((current) => current ? { ...current, points: current.points - item.pointsCost } : current);
      setMessage(`Đã đổi voucher giảm ${voucher.discountAmount.toLocaleString('vi-VN')} VND, hạn ${new Date(voucher.expiresAt).toLocaleDateString('vi-VN')}.`);
      const balance = await stayApi.rewardAccount(token);
      if (session.current === currentSession) setAccount(balance);
    } catch (failure) { if (session.current === currentSession) setError(failure instanceof Error ? failure.message : 'Không thể đổi thưởng.'); }
    finally { if (session.current === currentSession) setBusy(false); }
  };

  return <>
      {account && <Text style={styles.name}>{account.points} điểm</Text>}
      <LiveMessage text="Điểm được cộng sau khi hoàn tất lưu trú. Voucher áp dụng cho một booking, theo điều kiện trong danh mục." />
      {!!error && <LiveMessage text={error} />}
      {!!message && <LiveMessage text={message} />}
      {catalog.map((item) => <View key={item.id} style={styles.profile}>
        <Text style={styles.name}>{item.name}</Text>
        <Text style={styles.meta}>{item.pointsCost} điểm · đơn tối thiểu {item.minSpend.toLocaleString('vi-VN')} VND · {item.validityDays} ngày</Text>
        <LiveButton title="Đổi voucher" disabled={busy || !account || account.points < item.pointsCost} onPress={() => void redeem(item)} />
      </View>)}
      {catalogPage.hasMore && <LiveButton secondary title={catalogPage.loading ? 'Đang tải…' : 'Xem thêm phần thưởng'} disabled={catalogPage.loading} onPress={loadMoreCatalog} />}
  </>;
}

const styles = StyleSheet.create({
  profile: { backgroundColor: COLORS.bgSurface, borderRadius: 18, padding: 20, gap: 8, marginBottom: 16 },
  name: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.bold, fontSize: 22 },
  meta: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 15 },
});
