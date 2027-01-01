import { useScreenLayout } from '../../components/ui/useScreenLayout';
import { AppText as Text } from '../../components/ui/AppText';
import { AppTextInput as TextInput } from '../../components/ui/AppTextInput';
import { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Building2, MessageSquare, Users } from '../../constants/icons';
import { useSessionPage } from '../../components/dashboard/useSessionResource';
import { LoadingSkeleton, RefreshStatus } from '../../components/ui/AsyncFeedback';
import { formatVnd } from '../../components/live/LiveUi';
import { intakeApi, Proof } from '../../services/intake';
import { ApiError, stayApi } from '../../services/api';
import { useAppNotice } from '../../components/ui/AppNotice';
import { useLiveState } from '../../state/LiveState';

const tabs = [
  { id: 'PROPERTIES', label: 'Chỗ nghỉ chờ duyệt', icon: Building2 },
  { id: 'APPLICATIONS', label: 'Hồ sơ đối tác', icon: Users },
  { id: 'REVIEWS', label: 'Đánh giá', icon: MessageSquare },
] as const;

type ModerationTab = typeof tabs[number]['id'];
type ModerationItem = {
  id: string;
  title: string;
  detail: string;
  description: string | null;
  createdAt: string;
  version: number;
  hidden?: boolean;
  intake?: boolean;
};

export default function ModerationQueueScreen() {
  const { gutter, width, fontScale } = useScreenLayout();
  const stacked = width < 768 || fontScale >= 1.3;
  const { token } = useLiveState();
  const [tab, setTab] = useState<ModerationTab>('PROPERTIES');
  const [page, setPage] = useState(0);
  const [proof, setProof] = useState<{ id: string; version: number; data: Proof }>();
  const [saving, setSaving] = useState(false);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState('');
  const notify = useAppNotice();

  const loadQueue = useCallback((session: string, currentPage: number) => tab === 'PROPERTIES'
      ? stayApi.adminAccommodations(session, currentPage, 'PENDING').then((result) => ({
        ...result, content: result.content.map((item): ModerationItem => ({
          id: item.id,
          title: item.name,
          detail: [item.address, `${formatVnd(item.basePrice)} / đêm`].join(' · '),
          description: item.description,
          createdAt: item.createdAt,
          version: item.version,
        })),
      }))
      : tab === 'APPLICATIONS'
        ? stayApi.adminApplications(session, currentPage, 'PENDING').then((result) => ({
          ...result, content: result.content.map((item): ModerationItem => ({
            id: item.id,
            title: item.businessName,
            intake: !!item.email,
            detail: item.email ? [item.representative, item.email, item.phone, 'MST ' + item.taxCode,
              'Đăng ký kinh doanh ' + item.registrationNumber, item.address].join('\n') : 'Hồ sơ cũ · ' + item.userId,
            description: item.description,
            createdAt: item.createdAt,
            version: item.version,
          })),
        }))
        : stayApi.adminReviews(session, currentPage).then((result) => ({
          ...result, content: result.content.map((item): ModerationItem => ({
            id: item.id,
            title: `Đánh giá ${item.rating} sao`,
            detail: `Chỗ nghỉ ${item.accommodationId}`,
            description: item.reply ? `${item.comment || ''}\n\nPhản hồi từ chỗ ở: ${item.reply}` : item.comment,
            createdAt: item.createdAt,
            version: item.version,
            hidden: item.hidden,
          })),
        })), [tab]);
  const resource = useSessionPage(token, page, loadQueue, setPage);
  const items = resource.data?.content ?? [];
  const totalPages = resource.data?.totalPages ?? 0;
  const loading = resource.loading || resource.refreshing;
  const error = actionError || resource.error;

  const selectPage = (next: number) => {
    setProof(undefined);
    setReason('');
    setPage(next);
  };
  const selectTab = (next: ModerationTab) => {
    setActionError('');
    setReason('');
    setPage(0);
    setProof(undefined);
    setTab(next);
  };

  const viewProof = async (item: ModerationItem) => {
    if (!token || saving) return;
    setActionError('');
    setSaving(true);
    setProof(undefined);
    setReason('');
    try {
      setProof({ id: item.id, version: item.version, data: await intakeApi.proof(item.id, token) });
    } catch { setActionError('Không thể mở ảnh hồ sơ. Vui lòng thử lại.'); }
    finally { setSaving(false); }
  };

  const decide = async (item: ModerationItem, approve: boolean, changes = false) => {
    const decisionReason = reason.trim();
    if (!token || saving || loading || resource.error || !decisionReason) return;
    setSaving(true);
    setActionError('');
    try {
      const request = { reason: decisionReason, version: item.version };
      if (tab === 'PROPERTIES') {
        await stayApi.adminModerateAccommodation(item.id, { ...request, status: approve ? 'ACTIVE' : 'INACTIVE' }, token);
      } else if (tab === 'APPLICATIONS') {
        if (item.intake) {
          await intakeApi.decide(item.id, token, item.version, changes ? 'CHANGES' : approve ? 'APPROVED' : 'REJECTED', decisionReason);
          setProof(undefined);
        } else await stayApi.adminDecideApplication(item.id, { ...request, approved: approve }, token);
      } else {
        await stayApi.adminModerateReview(item.id, { ...request, hidden: !approve }, token);
      }
      setReason('');
      notify('Đã lưu quyết định.');
      resource.refresh();
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Không thể lưu quyết định.');
      if (failure instanceof ApiError && failure.code === 'CONCURRENT_UPDATE') resource.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Kiểm duyệt</Text>
        {!!token && (
          <Pressable accessibilityRole="button" disabled={loading || saving} onPress={() => { setActionError(''); setProof(undefined); setReason(''); resource.refresh(); }}>
            <Text style={styles.link}>{resource.error ? 'Thử lại' : 'Làm mới'}</Text>
          </Pressable>
        )}
      </View>

      {!token && <Text style={styles.detail}>Đăng nhập bằng tài khoản quản trị để kiểm duyệt.</Text>}
      {!!token && (
        <>
          <View style={[styles.actions, stacked && { alignItems: 'stretch' }]}>
            {tabs.map(({ id, label, icon: Icon }) => (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === id }}
                disabled={saving || tab === id}
                onPress={() => selectTab(id)}
                style={[styles.tab, tab === id && styles.tabSelected]}
              >
                <Icon size={16} color="#4648D4" />
                <Text style={styles.tabText}>{label}</Text>
              </Pressable>
            ))}
          </View>

          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {resource.loading && <LoadingSkeleton light label="Đang tải danh sách kiểm duyệt…" />}
          {resource.refreshing && <RefreshStatus light label="Đang cập nhật danh sách kiểm duyệt…" />}
          {!loading && !error && items.length === 0 && <Text style={styles.detail}>Không có mục nào ở tab này.</Text>}

          {items.length > 0 && items.some(item => !item.intake) && !proof && (
            <TextInput
              accessibilityLabel="Lý do kiểm duyệt"
              value={reason}
              onChangeText={setReason}
              placeholder="Nhập lý do trước khi chọn thao tác"
              placeholderTextColor="#6B7280"
              maxLength={1000}
              editable={!saving}
              style={styles.input}
            />
          )}
          {items.map((item) => {
            const viewing = proof?.id === item.id && proof.version === item.version;
            const canDecide = (item.intake ? viewing : !proof) && !loading && !resource.error && !saving && reason.trim().length > 0;
            return (
              <View key={item.id} style={[styles.card, stacked && { flexBasis: 'auto', width: '100%' }]}>
                <Text style={styles.itemTitle}>{item.title}</Text>
                <Text style={styles.detail}>{item.detail}</Text>
                {!!item.createdAt && <Text style={styles.detail}>{new Date(item.createdAt).toLocaleString('vi-VN')}</Text>}
                {!!item.description && <Text style={styles.description}>{item.description}</Text>}
                {item.intake && <>
                  <Pressable disabled={saving} onPress={() => viewing ? (setProof(undefined), setReason('')) : void viewProof(item)}>
                    <Text style={styles.link}>{viewing ? 'Đóng ảnh' : 'Xem giấy phép và ảnh cơ sở'}</Text>
                  </Pressable>
                  {viewing && proof && <>
                    {[proof.data.certificate, proof.data.photo].map((uri, i) =>
                      <Image key={i} accessibilityLabel={i ? 'Ảnh cơ sở' : 'Giấy phép'} source={{ uri }} resizeMode="contain" style={{ height: 360, width: '100%' }} />)}
                    <TextInput style={styles.input} value={reason} onChangeText={setReason} editable={!saving} maxLength={1000}
                      accessibilityLabel="Nội dung phản hồi" placeholder="Nội dung gửi cho người đăng ký" placeholderTextColor="#6B7280" />
                  </>}
                </>}
                {tab === 'REVIEWS' && <Text style={styles.detail}>{item.hidden ? 'Đang ẩn' : 'Đang hiển thị'}</Text>}
                <View style={[styles.actions, stacked && { alignItems: 'stretch' }]}>
                  {(tab !== 'REVIEWS' || item.hidden) && (
                    <Pressable
                      accessibilityRole="button"
                      disabled={!canDecide}
                      style={[styles.button, !canDecide && styles.disabled]}
                      onPress={() => void decide(item, true)}
                    >
                      <Text style={styles.buttonText}>{tab === 'REVIEWS' ? 'Hiện đánh giá' : item.intake ? 'Duyệt và cấp tài khoản' : 'Phê duyệt'}</Text>
                    </Pressable>
                  )}
                  {item.intake && <Pressable accessibilityRole="button" disabled={!canDecide}
                    style={[styles.button, !canDecide && styles.disabled]} onPress={() => void decide(item, false, true)}>
                    <Text style={styles.buttonText}>Yêu cầu bổ sung</Text>
                  </Pressable>}
                  {(tab !== 'REVIEWS' || !item.hidden) && (
                    <Pressable
                      accessibilityRole="button"
                      disabled={!canDecide}
                      style={[styles.button, styles.reject, !canDecide && styles.disabled]}
                      onPress={() => void decide(item, false)}
                    >
                      <Text style={styles.buttonText}>{tab === 'REVIEWS' ? 'Ẩn đánh giá' : 'Từ chối'}</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
          {(totalPages > 1 || page > 0) && (
            <View style={[styles.actions, stacked && { alignItems: 'stretch' }]}>
              <Pressable accessibilityRole="button" disabled={loading || saving || page === 0}
                onPress={() => selectPage(page - 1)}>
                <Text style={[styles.link, page === 0 && styles.disabled]}>Trang trước</Text>
              </Pressable>
              <Text style={styles.detail}>{page + 1} / {Math.max(page + 1, totalPages)}</Text>
              <Pressable accessibilityRole="button" disabled={loading || saving || page + 1 >= totalPages}
                onPress={() => selectPage(page + 1)}>
                <Text style={[styles.link, page + 1 >= totalPages && styles.disabled]}>Trang tiếp</Text>
              </Pressable>
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#F9FAFB' },
  content: { padding: 24, gap: 16, maxWidth: 1440, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  title: { color: '#111827', fontSize: 24, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  tab: { flexDirection: 'row', maxWidth: '100%', minHeight: 48, alignItems: 'center', padding: 12, gap: 8, borderRadius: 8, backgroundColor: '#FFFFFF' },
  tabSelected: { backgroundColor: '#EEF2FF' },
  tabText: { color: '#4648D4', fontWeight: '600', fontSize: 14, flexShrink: 1 },
  link: { color: '#4648D4', fontWeight: '600', paddingVertical: 12, flexShrink: 1, minHeight: 48 },
  detail: { color: '#4B5563', flexShrink: 1 },
  description: { color: '#111827' },
  error: { color: '#B91C1C' },
  input: { color: '#111827', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#9CA3AF', borderRadius: 8, padding: 12 },
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, padding: 16, gap: 8 },
  itemTitle: { color: '#111827', fontSize: 18, fontWeight: '700' },
  button: { minHeight: 48, maxWidth: '100%', justifyContent: 'center', borderRadius: 12, padding: 12, backgroundColor: '#4648D4' },
  reject: { backgroundColor: '#B91C1C' },
  disabled: { opacity: 0.55 },
  buttonText: { color: '#FFFFFF', fontWeight: '600', textAlign: 'center' },
});
