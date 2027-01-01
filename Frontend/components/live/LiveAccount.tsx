import React, { useCallback, useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { COLORS, TYPOGRAPHY } from '../../constants/tokens';
import { useLiveState } from '../../state/LiveState';
import { useAppNotice } from '../ui/AppNotice';
import { LoadingSkeleton, RefreshStatus } from '../ui/AsyncFeedback';
import { useSessionResource } from '../dashboard/useSessionResource';
import { useCatalogPages } from '../room/useCatalogPages';
import { LiveButton, LiveField, LiveMessage, LiveScreen } from './LiveUi';
import { accessDenied, ApiError, ApiRewardCatalog, ManagementApplication, stayApi } from '../../services/api';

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

function PartnerApplicationForm({ token, userRole, onRefreshRole }: { token: string; userRole: string; onRefreshRole: () => Promise<void> }) {
  const notify = useAppNotice();
  const [application, setApplication] = useState<ManagementApplication | null>(null);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [retry, setRetry] = useState(0);
  const [businessName, setBusinessName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [readError, setReadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const readVersion = useRef(0);
  const submitSession = useRef(0);
  const submitting = useRef(false);

  useFocusEffect(useCallback(() => {
    submitSession.current += 1;
    submitting.current = false;
    setBusy(false);
    return () => { submitSession.current += 1; };
  }, [token]));

  useFocusEffect(useCallback(() => {
    const revision = ++readVersion.current;
    setLoading(true);
    setReadError('');
    void stayApi.myPartnerApplication(token).then((current) => {
      if (revision === readVersion.current) { setApplication(current); setLoaded(true); }
    }).catch((failure) => {
      if (revision !== readVersion.current) return;
      if (accessDenied(failure) || (failure instanceof ApiError && failure.status === 404)) {
        setApplication(null);
        setLoaded(false);
      }
      setReadError(failure instanceof Error ? failure.message : 'Không thể tải hồ sơ.');
    }).finally(() => { if (revision === readVersion.current) setLoading(false); });
    return () => { readVersion.current += 1; };
  }, [token, retry]));

  const submit = async () => {
    if (submitting.current || busy || loading || readError || !businessName.trim() || !description.trim()) return;
    submitting.current = true;
    const session = submitSession.current;
    setBusy(true);
    setSubmitError('');
    try {
      const submitted = await stayApi.submitPartnerApplication({ businessName: businessName.trim(), description: description.trim() }, token);
      if (session !== submitSession.current) return;
      readVersion.current += 1;
      setApplication(submitted);
      setLoading(false);
      setReadError('');
      notify('Đã gửi hồ sơ đối tác.');
    } catch (failure) {
      if (session === submitSession.current) setSubmitError(failure instanceof Error ? failure.message : 'Không thể gửi hồ sơ.');
    } finally {
      if (session === submitSession.current) {
        submitting.current = false;
        setBusy(false);
      }
    }
  };

  if (!application || application.email) return null;
  const isDemotedOrAwaitingRefresh = userRole === 'CUSTOMER' && application?.status === 'APPROVED';
  const isPendingReview = application?.status === 'PENDING';

  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={styles.profile}>
      <Text style={styles.name}>Hồ sơ đối tác</Text>
      {loading && (loaded ? <RefreshStatus label="Đang cập nhật hồ sơ đối tác…" /> : <LoadingSkeleton label="Đang tải hồ sơ đối tác…" variant="compact" />)}
      {!!readError && <><LiveMessage text={readError} /><LiveButton secondary title="Tải lại hồ sơ" onPress={() => setRetry((value) => value + 1)} /></>}
      {!!submitError && <LiveMessage text={submitError} />}
      {loaded && (isPendingReview ? (
        <Text style={styles.meta}>Hồ sơ đang chờ quản trị viên xét duyệt.</Text>
      ) : (
        <>
          {isDemotedOrAwaitingRefresh && (
            <View style={{ gap: 8 }}>
              <Text style={styles.meta}>
                Hồ sơ trước đây đã được duyệt. Nếu bạn vừa được duyệt, hãy bấm làm mới trạng thái tài khoản; nếu tài khoản đã được chuyển về Khách hàng, bạn có thể gửi hồ sơ đăng ký lại bên dưới.
              </Text>
              <LiveButton secondary title="Làm mới trạng thái tài khoản" onPress={() => void onRefreshRole().catch(() => {})} />
            </View>
          )}
          {application?.status === 'REJECTED' && application.reason && (
            <Text style={styles.meta}>Lý do từ chối lần trước: {application.reason}</Text>
          )}
          <LiveField label="Tên cơ sở kinh doanh" value={businessName} onChangeText={setBusinessName} maxLength={200} editable={!busy} />
          <LiveField label="Mô tả hoạt động lưu trú" value={description} onChangeText={setDescription} maxLength={2000} editable={!busy} />
          <LiveButton
            title={busy ? 'Đang gửi…' : (isDemotedOrAwaitingRefresh ? 'Gửi lại hồ sơ đối tác' : 'Gửi hồ sơ đối tác')}
            disabled={busy || loading || !!readError || !businessName.trim() || !description.trim()}
            onPress={() => void submit()}
          />
        </>
      ))}
    </View>
  </KeyboardAvoidingView>;
}

export function LiveProfileScreen() {
  const { token, user, isHydrating, logout, updateProfile, changePassword, refreshProfile } = useLiveState();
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

  if (isHydrating) return <LiveScreen title="Tài khoản"><LoadingSkeleton label="Đang khôi phục phiên đăng nhập…" /></LiveScreen>;
  if (!user || !token) return <AuthExperience guestProfile />;
  return <ProfilePanel key={user.id} account={{ user, updateProfile, changePassword, logout }} points={user.loyaltyPoints}
    feedback={refreshing ? <RefreshStatus label="Đang cập nhật hồ sơ…" /> : error ? <View><LiveMessage text={error} /><LiveButton title="Tải lại hồ sơ" onPress={() => setRetry((value) => value + 1)} /></View> : undefined}>
    <LiveButton secondary title="Thông báo" onPress={() => router.push('/notifications')} />
    <LiveButton secondary title="Trung tâm hỗ trợ" onPress={() => router.push('/support')} />
    {user.role === 'CUSTOMER' && <PartnerApplicationForm key={token} token={token} userRole={user.role} onRefreshRole={refreshProfile} />}
  </ProfilePanel>;
}

export function LiveRewardsScreen() {
  const { user, token, isHydrating } = useLiveState();
  return <LiveScreen title="Điểm thưởng" back>
    {isHydrating ? <LoadingSkeleton label="Đang khôi phục phiên đăng nhập…" />
      : !token || !user ? <LiveMessage text="Đăng nhập để xem và đổi điểm thưởng." />
      : user.role !== 'CUSTOMER' ? <LiveMessage text={`Tính năng tích điểm và đổi voucher dành cho tài khoản Khách hàng (hiện tại: ${user.role}).`} />
      : <AccountRewards key={token} token={token} />}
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
