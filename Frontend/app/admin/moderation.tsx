import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Building2, MessageSquare, Users } from '../../constants/icons';
import { formatVnd } from '../../components/live/LiveUi';
import { stayApi } from '../../services/api';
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
};

export default function ModerationQueueScreen() {
  const { token } = useLiveState();
  const [tab, setTab] = useState<ModerationTab>('PROPERTIES');
  const [items, setItems] = useState<ModerationItem[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    setItems([]);
    setTotalPages(0);
    setError('');
    setLoading(Boolean(token));
    if (!token) return;

    let active = true;
    const request = tab === 'PROPERTIES'
      ? stayApi.adminAccommodations(token, page, 'PENDING').then((result) => ({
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
        ? stayApi.adminApplications(token, page, 'PENDING').then((result) => ({
          ...result, content: result.content.map((item): ModerationItem => ({
            id: item.id,
            title: item.businessName,
            detail: `Mã tài khoản ${item.userId}`,
            description: item.description,
            createdAt: item.createdAt,
            version: item.version,
          })),
        }))
        : stayApi.adminReviews(token, page).then((result) => ({
          ...result, content: result.content.map((item): ModerationItem => ({
            id: item.id,
            title: `Đánh giá ${item.rating} sao`,
            detail: `Chỗ nghỉ ${item.accommodationId}`,
            description: item.reply ? `${item.comment || ''}\n\nPhản hồi từ chỗ ở: ${item.reply}` : item.comment,
            createdAt: item.createdAt,
            version: item.version,
            hidden: item.hidden,
          })),
        }));

    void request.then((result) => {
      if (!active) return;
      const lastPage = Math.max(0, result.totalPages - 1);
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }
      setItems(result.content);
      setTotalPages(result.totalPages);
    }).catch((failure: unknown) => {
      if (active) setError(failure instanceof Error ? failure.message : 'Không thể tải danh sách kiểm duyệt.');
    }).finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [token, tab, page, reload]);

  const selectTab = (next: ModerationTab) => {
    setItems([]);
    setFeedback('');
    setError('');
    setReason('');
    setPage(0);
    setTab(next);
  };

  const decide = async (item: ModerationItem, approve: boolean) => {
    const decisionReason = reason.trim();
    if (!token || saving || !decisionReason) return;
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      const request = { reason: decisionReason, version: item.version };
      if (tab === 'PROPERTIES') {
        await stayApi.adminModerateAccommodation(item.id, { ...request, status: approve ? 'ACTIVE' : 'INACTIVE' }, token);
      } else if (tab === 'APPLICATIONS') {
        await stayApi.adminDecideApplication(item.id, { ...request, approved: approve }, token);
      } else {
        await stayApi.adminModerateReview(item.id, { ...request, hidden: !approve }, token);
      }
      setReason('');
      setFeedback('Đã lưu quyết định.');
      setReload((current) => current + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể lưu quyết định.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Kiểm duyệt</Text>
        {!!token && (
          <Pressable accessibilityRole="button" disabled={loading || saving} onPress={() => setReload((current) => current + 1)}>
            <Text style={styles.link}>Làm mới</Text>
          </Pressable>
        )}
      </View>

      {!token && <Text style={styles.detail}>Đăng nhập bằng tài khoản quản trị để kiểm duyệt.</Text>}
      {!!token && (
        <>
          <View style={styles.actions}>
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
                <Text style={styles.link}>{label}</Text>
              </Pressable>
            ))}
          </View>

          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {!!feedback && <Text accessibilityLiveRegion="polite" style={styles.feedback}>{feedback}</Text>}
          {loading && <ActivityIndicator color="#4648D4" accessibilityLabel="Đang tải" />}
          {!loading && !error && items.length === 0 && <Text style={styles.detail}>Không có mục nào ở tab này.</Text>}

          {items.length > 0 && (
            <TextInput
              accessibilityLabel="Lý do kiểm duyệt"
              value={reason}
              onChangeText={setReason}
              placeholder="Nhập lý do trước khi chọn thao tác"
              maxLength={1000}
              editable={!saving}
              style={styles.input}
            />
          )}
          {items.map((item) => {
            const canDecide = !loading && !saving && reason.trim().length > 0;
            return (
              <View key={item.id} style={styles.card}>
                <Text style={styles.itemTitle}>{item.title}</Text>
                <Text style={styles.detail}>{item.detail}</Text>
                {!!item.createdAt && <Text style={styles.detail}>{new Date(item.createdAt).toLocaleString('vi-VN')}</Text>}
                {!!item.description && <Text style={styles.description}>{item.description}</Text>}
                {tab === 'REVIEWS' && <Text style={styles.detail}>{item.hidden ? 'Đang ẩn' : 'Đang hiển thị'}</Text>}
                <View style={styles.actions}>
                  {(tab !== 'REVIEWS' || item.hidden) && (
                    <Pressable
                      accessibilityRole="button"
                      disabled={!canDecide}
                      style={[styles.button, !canDecide && styles.disabled]}
                      onPress={() => void decide(item, true)}
                    >
                      <Text style={styles.buttonText}>{tab === 'REVIEWS' ? 'Hiện đánh giá' : 'Phê duyệt'}</Text>
                    </Pressable>
                  )}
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
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" disabled={loading || saving || page === 0}
                onPress={() => setPage((current) => current - 1)}>
                <Text style={[styles.link, page === 0 && styles.disabled]}>Trang trước</Text>
              </Pressable>
              <Text style={styles.detail}>{page + 1} / {Math.max(page + 1, totalPages)}</Text>
              <Pressable accessibilityRole="button" disabled={loading || saving || page + 1 >= totalPages}
                onPress={() => setPage((current) => current + 1)}>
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
  title: { color: '#111827', fontSize: 26, fontWeight: '800' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  tab: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 8, borderRadius: 8, backgroundColor: '#FFFFFF' },
  tabSelected: { backgroundColor: '#EEF2FF' },
  link: { color: '#4648D4', fontWeight: '700', paddingVertical: 4 },
  detail: { color: '#4B5563', flexShrink: 1 },
  description: { color: '#111827' },
  error: { color: '#B91C1C' },
  feedback: { color: '#065F46' },
  input: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#9CA3AF', borderRadius: 8, padding: 12 },
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, padding: 16, gap: 8 },
  itemTitle: { color: '#111827', fontSize: 18, fontWeight: '700' },
  button: { borderRadius: 8, padding: 12, backgroundColor: '#4648D4' },
  reject: { backgroundColor: '#B91C1C' },
  disabled: { opacity: 0.55 },
  buttonText: { color: '#FFFFFF', fontWeight: '700' },
});
