import { AppText as Text } from '../../components/ui/AppText';
import { AppTextInput as TextInput } from '../../components/ui/AppTextInput';
import React, { useCallback, useState } from 'react';
import { Platform, StyleSheet, View, ViewStyle } from 'react-native';
import {
  PARTNER_THEME,
  PartnerActionButton,
  PartnerBadge,
  PartnerChoices,
  PartnerNotice,
  PartnerLoadState,
  PartnerPageControls,
  PartnerEmptyState,
  partnerError,
  usePartnerPage,
  usePartnerResource,
  PartnerPanel,
  PartnerScreen,
  PartnerStatCard,
} from '../../components/dashboard/PartnerWorkspace';
import { Building2, CheckCircle2, MessageSquare, Sparkles, Star, Users } from '../../constants/icons';
import { TYPOGRAPHY } from '../../constants/tokens';
import { apiEnabled, ApiError, stayApi } from '../../services/api';
import { useAppNotice } from '../../components/ui/AppNotice';
import { useLiveState } from '../../state/LiveState';

type PartnerReviewItem = {
  id: string;
  guestName: string;
  stayName: string;
  roomName: string;
  rating: number;
  createdAt: string;
  comment: string | null;
  reply?: string | null;
  hidden?: boolean;
  version?: number;
};

const INITIAL_REVIEWS: PartnerReviewItem[] = [
  {
    id: 'rev-1',
    guestName: 'Lê Hoàng Nam',
    stayName: 'StayFinder Oceanfront Resort Đà Nẵng',
    roomName: 'Deluxe Hướng Biển Ban Công',
    rating: 5,
    createdAt: '18/11/2026',
    comment: 'Phòng sạch đẹp, view biển Mỹ Khê rất thoáng. Nhân viên lễ tân hỗ trợ nhận phòng sớm cực kỳ nhiệt tình, bữa sáng buffet đa dạng.',
    reply: 'Cảm ơn anh Nam đã lựa chọn StayFinder Oceanfront Resort! Rất mong được đón tiếp anh trong chuyến đi sắp tới.',
  },
  {
    id: 'rev-2',
    guestName: 'Phạm Thu Hà',
    stayName: 'Emerald Boutique Hotel Hội An',
    roomName: 'Heritage Superior Twin',
    rating: 4,
    createdAt: '24/11/2026',
    comment: 'Vị trí gần phố cổ Hội An rất tiện đi dạo buổi tối, không gian yên tĩnh, kiến trúc đẹp. Wifi tầng 3 hơi chậm vào giờ cao điểm.',
  },
  {
    id: 'rev-3',
    guestName: 'Trần Quang Huy',
    stayName: 'StayFinder Oceanfront Resort Đà Nẵng',
    roomName: 'Oceanfront Family Suite',
    rating: 5,
    createdAt: '27/11/2026',
    comment: 'Gia đình 4 người ở cực kỳ thoải mái, hồ bơi vô cực sạch và đẹp hơn ảnh. Dịch vụ đưa đón sân bay đúng giờ.',
  },
];

const FILTERS = [
  ['ALL', 'Tất cả đánh giá'],
  ['5', '5 sao'],
  ['4', '4 sao'],
  ['3', '3 sao'],
  ['2', '2 sao'],
  ['1', '1 sao'],
  ['UNREPLIED', 'Chưa phản hồi'],
] as const;
type ReviewFilter = typeof FILTERS[number][0];

function StarRow({ rating }: { rating: number }) {
  return (
    <View style={styles.stars}>
      {[1, 2, 3, 4, 5].map((index) => (
        <Star
          key={index}
          size={15}
          color={index <= rating ? '#F59E0B' : '#D1D5DB'}
        />
      ))}
      <Text style={styles.ratingNum}>{rating}.0</Text>
    </View>
  );
}

export default function PartnerReviewsScreen() {
  const { token } = useLiveState();
  const [items, setItems] = useState<PartnerReviewItem[]>(apiEnabled ? [] : INITIAL_REVIEWS);
  const [filter, setFilter] = useState<ReviewFilter>('ALL');
  const [page, setPage] = useState(0);
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [draftReply, setDraftReply] = useState('');
  const notify = useAppNotice();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback((currentToken: string, currentPage: number) => stayApi.partnerReviews(currentToken, currentPage, {
    rating: /^[1-5]$/.test(filter) ? Number(filter) : undefined,
    replied: filter === 'UNREPLIED' ? false : undefined,
  }), [filter]);
  const reviews = usePartnerPage(apiEnabled ? token : null, page, load, setPage);
  const stats = usePartnerResource(apiEnabled ? token : null, stayApi.partnerReviewStatistics);
  const staleReviews = reviews.refreshing || !!reviews.error;
  const total = apiEnabled ? stats.data?.totalReviews : items.length;
  const repliedCount = apiEnabled ? stats.data?.repliedCount : items.filter((item) => Boolean(item.reply)).length;
  const average = apiEnabled ? stats.data?.averageRating : items.reduce((sum, item) => sum + item.rating, 0) / Math.max(1, items.length);
  const satisfied = apiEnabled ? stats.data?.satisfiedCount : items.filter((item) => item.rating >= 4).length;
  const visible: PartnerReviewItem[] = apiEnabled ? reviews.data?.content ?? [] : items.filter((item) => {
    if (/^[1-5]$/.test(filter)) return item.rating === Number(filter);
    return filter !== 'UNREPLIED' || !item.reply;
  });

  const submitReply = async (item: PartnerReviewItem) => {
    if (!draftReply.trim() || busy || staleReviews || item.hidden || (apiEnabled && !token)) return;
    setBusy(true); setError('');
    try {
      if (apiEnabled && token) {
        await stayApi.replyPartnerReview(item.id, { reply: draftReply.trim(), version: item.version! }, token);
        reviews.refresh(); stats.refresh();
      } else setItems((current) => current.map((row) => row.id === item.id ? { ...row, reply: draftReply.trim() } : row));
      setReplyingId(null); setDraftReply(''); notify('Đã lưu phản hồi công khai đến khách hàng.');
    } catch (failure) {
      setError(partnerError(failure, 'Không thể lưu phản hồi.'));
      if (failure instanceof ApiError && failure.code === 'CONCURRENT_UPDATE') {
        reviews.refresh(); stats.refresh(); setReplyingId(null);
        setError('Đánh giá đã được cập nhật. Kiểm tra nội dung mới trước khi gửi lại phản hồi.');
      }
    } finally { setBusy(false); }
  };

  return (
    <PartnerScreen title="Đánh giá từ khách" description="Theo dõi trải nghiệm lưu trú và phản hồi nhanh để nâng cao điểm uy tín chỗ nghỉ."
      action={<PartnerActionButton title="Làm mới" variant="secondary" disabled={busy} onPress={() => { reviews.refresh(); stats.refresh(); setReplyingId(null); }} />}>
      {apiEnabled && <PartnerLoadState {...stats} retry={stats.refresh} />}
      <View style={styles.kpiGrid}>
        <PartnerStatCard label="Điểm đánh giá trung bình" value={average == null ? '—' : `${average.toFixed(1)} / 5.0`} icon={Star} tone="warning" />
        <PartnerStatCard label="Đánh giá công khai" value={total == null ? '—' : String(total)} icon={MessageSquare} tone="info" />
        <PartnerStatCard label="Đã phản hồi" value={repliedCount == null || total == null ? '—' : `${repliedCount}/${total}`} icon={CheckCircle2} tone="success" />
        <PartnerStatCard label="Khách hài lòng (≥ 4★)" value={satisfied == null || total == null ? '—' : `${Math.round(satisfied / Math.max(1, total) * 100)}%`} icon={Sparkles} tone="success" />
      </View>
      {error ? <PartnerNotice text={error} tone="danger" /> : null}
      <PartnerPanel><PartnerChoices options={FILTERS} selected={filter} onSelect={(next) => {
        if (busy) return;
        setFilter(next); setPage(0); setReplyingId(null); setError('');
      }} /></PartnerPanel>
      {apiEnabled && <PartnerLoadState {...reviews} retry={reviews.refresh} />}
      {!reviews.loading && !reviews.error && visible.length === 0 && <PartnerEmptyState icon={MessageSquare}
        title="Chưa có đánh giá phù hợp" description="Đánh giá của khách sau khi hoàn tất lưu trú sẽ xuất hiện tại đây." />}
      <View style={styles.list}>
        {visible.map((item) => {
          const initials = item.guestName.split(' ').slice(-2).map((part) => part[0]).join('').toUpperCase();
          const isReplying = replyingId === item.id;
          return (
            <PartnerPanel key={item.id} style={styles.reviewCard}>
              <View style={styles.reviewTop}>
                <View style={styles.guestRow}>
                  <View style={styles.avatar}><Text style={styles.avatarText}>{initials}</Text></View>
                  <View style={styles.guestMeta}>
                    <Text style={styles.guestName}>{item.guestName}</Text>
                    <View style={styles.stayRow}><Building2 size={12} color={PARTNER_THEME.muted} />
                      <Text style={styles.stayText}>{item.stayName} · {item.roomName}</Text></View>
                  </View>
                </View>
                <View style={styles.ratingBox}><StarRow rating={item.rating} />
                  <Text style={styles.dateText}>{apiEnabled ? new Date(item.createdAt).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : item.createdAt}</Text>
                </View>
              </View>
              {item.hidden && <PartnerNotice text="Đánh giá đang được quản trị viên ẩn. Phản hồi chỉ được chỉnh sửa sau khi đánh giá hiển thị lại." tone="warning" />}
              <Text style={styles.comment}>{item.comment}</Text>
              {item.reply && !isReplying && <View style={styles.replyBox}>
                <View style={styles.replyHeader}><Users size={13} color={PARTNER_THEME.primary} />
                  <Text style={styles.replyLabel}>Phản hồi của đối tác</Text><PartnerBadge label="Đã phản hồi" tone="success" />
                </View><Text style={styles.replyText}>{item.reply}</Text>
              </View>}
              {isReplying ? <View style={styles.replyForm}>
                <TextInput accessibilityLabel="Nhập phản hồi cho khách" multiline maxLength={2000} editable={!busy}
                  placeholder="Nhập phản hồi đến khách hàng…" placeholderTextColor={PARTNER_THEME.muted}
                  value={draftReply} onChangeText={setDraftReply} style={styles.replyInput} />
                <View style={styles.replyActions}>
                  <PartnerActionButton title={busy ? 'Đang lưu…' : 'Lưu phản hồi'} disabled={busy || staleReviews || !draftReply.trim() || !!item.hidden} onPress={() => void submitReply(item)} />
                  <PartnerActionButton title="Hủy" variant="secondary" disabled={busy} onPress={() => { setReplyingId(null); setDraftReply(''); }} />
                </View>
              </View> : !item.hidden && <View style={styles.footerAction}>
                {!item.reply && <PartnerBadge label="Chưa phản hồi" tone="warning" />}
                <PartnerActionButton title={item.reply ? 'Chỉnh sửa phản hồi' : 'Viết phản hồi'} variant="soft" disabled={busy || staleReviews}
                  icon={<MessageSquare size={14} color={PARTNER_THEME.primary} />}
                  onPress={() => { setReplyingId(item.id); setDraftReply(item.reply ?? ''); setError(''); }} />
              </View>}
            </PartnerPanel>
          );
        })}
      </View>
      {apiEnabled && <PartnerPageControls page={page} totalPages={reviews.data?.totalPages ?? 0}
        onPage={(next) => { if (!busy) { setPage(next); setReplyingId(null); } }} />}
    </PartnerScreen>
  );
}

const family = TYPOGRAPHY.families;
const styles = StyleSheet.create({
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  list: { gap: 14 },
  reviewCard: { gap: 14 },
  reviewTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  guestRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0, flexBasis: 200 },
  avatar: {
    minWidth: 42,
    minHeight: 42,
    padding: 4,
    flexShrink: 0,
    borderRadius: 999,
    backgroundColor: PARTNER_THEME.primarySoft,
    borderWidth: 1,
    borderColor: PARTNER_THEME.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: PARTNER_THEME.primary, fontFamily: family.bold, fontSize: 14 },
  guestMeta: { flex: 1, minWidth: 0, gap: 3 },
  guestName: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 15 },
  stayRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  stayText: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 12, flexShrink: 1 },
  ratingBox: { alignItems: 'flex-end', gap: 4 },
  stars: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  ratingNum: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 14, marginLeft: 4 },
  dateText: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 12 },
  comment: { color: PARTNER_THEME.ink, fontFamily: family.regular, fontSize: 14, lineHeight: 22 },
  replyBox: {
    gap: 6,
    padding: 14,
    borderRadius: 12,
    backgroundColor: PARTNER_THEME.primarySoft,
    borderWidth: 1,
    borderColor: PARTNER_THEME.primaryBorder,
  },
  replyHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  replyLabel: { color: PARTNER_THEME.primary, fontFamily: family.semibold, fontSize: 14, marginRight: 4 },
  replyText: { color: PARTNER_THEME.dark, fontFamily: family.regular, fontSize: 14, lineHeight: 20 },
  replyForm: { gap: 10, paddingTop: 4 },
  replyInput: {
    minHeight: 84,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PARTNER_THEME.borderStrong,
    backgroundColor: PARTNER_THEME.surfaceMuted,
    color: PARTNER_THEME.ink,
    fontFamily: family.regular,
    fontSize: 16,
    textAlignVertical: 'top',
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as unknown as ViewStyle : {}),
  },
  replyActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  footerAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: PARTNER_THEME.border,
  },
});
