import React, { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View, ViewStyle } from 'react-native';
import {
  PARTNER_THEME,
  PartnerActionButton,
  PartnerBadge,
  PartnerChoices,
  PartnerNotice,
  PartnerPanel,
  PartnerScreen,
  PartnerStatCard,
} from '../../components/dashboard/PartnerWorkspace';
import { Building2, CheckCircle2, MessageSquare, Sparkles, Star, Users } from '../../constants/icons';
import { TYPOGRAPHY } from '../../constants/tokens';
import { apiEnabled } from '../../services/api';

type PartnerReviewItem = {
  id: string;
  guestName: string;
  stayName: string;
  roomName: string;
  rating: number;
  createdAt: string;
  comment: string;
  reply?: string;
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
  const [items, setItems] = useState<PartnerReviewItem[]>(INITIAL_REVIEWS);
  const [filter, setFilter] = useState<ReviewFilter>('ALL');
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [draftReply, setDraftReply] = useState('');
  const [notice, setNotice] = useState('');

  const avgRating = useMemo(() => {
    if (items.length === 0) return '0.0';
    const total = items.reduce((sum, item) => sum + item.rating, 0);
    return (total / items.length).toFixed(1);
  }, [items]);

  const repliedCount = items.filter((item) => Boolean(item.reply)).length;

  const visible = items.filter((item) => {
    if (filter === '5') return item.rating === 5;
    if (filter === '4') return item.rating === 4;
    if (filter === 'UNREPLIED') return !item.reply;
    return true;
  });

  const submitReply = (id: string) => {
    if (!draftReply.trim()) return;
    setItems((current) => current.map((item) => (item.id === id ? { ...item, reply: draftReply.trim() } : item)));
    setReplyingId(null);
    setDraftReply('');
    setNotice('Đã gửi phản hồi công khai đến khách hàng.');
  };

  return (
    <PartnerScreen
      title="Đánh giá từ khách"
      description="Theo dõi trải nghiệm lưu trú và phản hồi nhanh để nâng cao điểm uy tín chỗ nghỉ."
    >
      {apiEnabled ? (
        <PartnerNotice
          text="API phản hồi đánh giá cho đối tác đang hiển thị ở chế độ xem trước. Khách hàng vẫn có thể gửi đánh giá sau khi hoàn thành đơn."
          tone="info"
        />
      ) : null}

      <View style={styles.kpiGrid}>
        <PartnerStatCard label="Điểm đánh giá trung bình" value={`${avgRating} / 5.0`} hint="Xuất sắc" icon={Star} tone="warning" />
        <PartnerStatCard label="Tổng lượt đánh giá" value={String(items.length)} hint="Đã xác thực" icon={MessageSquare} tone="info" />
        <PartnerStatCard label="Đã phản hồi" value={`${repliedCount}/${items.length}`} hint={`${Math.round((repliedCount / Math.max(1, items.length)) * 100)}%`} icon={CheckCircle2} tone="success" />
        <PartnerStatCard label="Khách hài lòng (≥ 4★)" value="100%" hint="Tích cực" icon={Sparkles} tone="success" />
      </View>

      {notice ? <PartnerNotice text={notice} tone="success" /> : null}

      <PartnerPanel>
        <PartnerChoices options={FILTERS} selected={filter} onSelect={setFilter} />
      </PartnerPanel>

      <View style={styles.list}>
        {visible.map((item) => {
          const initials = item.guestName.split(' ').slice(-2).map((part) => part[0]).join('').toUpperCase();
          const isReplying = replyingId === item.id;
          return (
            <PartnerPanel key={item.id} style={styles.reviewCard}>
              <View style={styles.reviewTop}>
                <View style={styles.guestRow}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{initials}</Text>
                  </View>
                  <View style={styles.guestMeta}>
                    <Text style={styles.guestName}>{item.guestName}</Text>
                    <View style={styles.stayRow}>
                      <Building2 size={12} color={PARTNER_THEME.muted} />
                      <Text style={styles.stayText}>{item.stayName} · {item.roomName}</Text>
                    </View>
                  </View>
                </View>
                <View style={styles.ratingBox}>
                  <StarRow rating={item.rating} />
                  <Text style={styles.dateText}>{item.createdAt}</Text>
                </View>
              </View>

              <Text style={styles.comment}>{item.comment}</Text>

              {item.reply ? (
                <View style={styles.replyBox}>
                  <View style={styles.replyHeader}>
                    <Users size={13} color={PARTNER_THEME.primary} />
                    <Text style={styles.replyLabel}>Phản hồi của đối tác</Text>
                    <PartnerBadge label="Đã phản hồi" tone="success" />
                  </View>
                  <Text style={styles.replyText}>{item.reply}</Text>
                </View>
              ) : isReplying ? (
                <View style={styles.replyForm}>
                  <TextInput
                    accessibilityLabel="Nhập phản hồi cho khách"
                    multiline
                    placeholder="Nhập lời cảm ơn hoặc phản hồi lịch sự đến khách hàng…"
                    placeholderTextColor={PARTNER_THEME.muted}
                    value={draftReply}
                    onChangeText={setDraftReply}
                    style={styles.replyInput}
                  />
                  <View style={styles.replyActions}>
                    <PartnerActionButton title="Gửi phản hồi" disabled={!draftReply.trim()} onPress={() => submitReply(item.id)} />
                    <PartnerActionButton title="Hủy" variant="secondary" onPress={() => { setReplyingId(null); setDraftReply(''); }} />
                  </View>
                </View>
              ) : (
                <View style={styles.footerAction}>
                  <PartnerBadge label="Chưa phản hồi" tone="warning" />
                  <PartnerActionButton
                    title="Viết phản hồi"
                    variant="soft"
                    icon={<MessageSquare size={14} color={PARTNER_THEME.primary} />}
                    onPress={() => { setReplyingId(item.id); setDraftReply(''); setNotice(''); }}
                  />
                </View>
              )}
            </PartnerPanel>
          );
        })}
      </View>
    </PartnerScreen>
  );
}

const family = TYPOGRAPHY.families;
const styles = StyleSheet.create({
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  list: { gap: 14 },
  reviewCard: { gap: 14 },
  reviewTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  guestRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 240 },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 999,
    backgroundColor: PARTNER_THEME.primarySoft,
    borderWidth: 1,
    borderColor: PARTNER_THEME.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: PARTNER_THEME.primary, fontFamily: family.bold, fontSize: 14 },
  guestMeta: { flex: 1, gap: 3 },
  guestName: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 15 },
  stayRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  stayText: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 12, flexShrink: 1 },
  ratingBox: { alignItems: 'flex-end', gap: 4 },
  stars: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  ratingNum: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 13, marginLeft: 4 },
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
  replyLabel: { color: PARTNER_THEME.primary, fontFamily: family.semibold, fontSize: 13, marginRight: 4 },
  replyText: { color: PARTNER_THEME.dark, fontFamily: family.regular, fontSize: 13, lineHeight: 20 },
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
    fontSize: 14,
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
