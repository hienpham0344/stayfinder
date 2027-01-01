import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '../ui/useReducedMotion';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { AppTextInput as TextInput } from '../ui/AppTextInput';
import { Star } from '../../constants/icons';
import { COLORS } from '../../constants/tokens';
import { stayApi, type ApiBooking } from '../../services/api';
import { useLiveState } from '../../state/LiveState';
import { formatVnd, LiveButton, LiveMessage } from '../live/LiveUi';
import { bookingStyles as styles } from './MyBookingsExperience';
import { reviewProperties, snapshotTitle } from './bookingList';

export type BookingAction = { type: 'cancel' | 'review'; booking: ApiBooking };

export function BookingActionDialog({ action, token, close, finished }: {
  action: BookingAction; token: string; close: () => void; finished: (message: string) => void;
}) {
  const { cancelBooking } = useLiveState();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { booking } = action;
  const properties = reviewProperties(booking.details);
  const [accommodationId, setAccommodationId] = useState(properties.keys().next().value || '');
  const [reviewId, setReviewId] = useState('');
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [ready, setReady] = useState(action.type === 'cancel');
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const verifyBeforeCreate = useRef(false);

  useEffect(() => {
    if (action.type !== 'review') return;
    let active = true;
    setReady(false); setError('');
    void stayApi.getBookingReview(booking.id, token).then((existing) => {
      if (!active) return;
      if (existing) {
        setReviewId(existing.id); setAccommodationId(existing.accommodationId);
        setRating(existing.rating); setComment(existing.comment ?? '');
      }
      setReady(true);
    }).catch((failure) => { if (active) setError(failure instanceof Error ? failure.message : 'Không tải được đánh giá.'); });
    return () => { active = false; };
  }, [action.type, booking.id, token, attempt]);

  const submit = async () => {
    if (saving.current || !ready || (action.type === 'review' && (!rating || (!reviewId && !accommodationId)))) return;
    saving.current = true; setBusy(true); setError('');
    try {
      if (action.type === 'cancel') {
        await cancelBooking(booking.id);
        finished(booking.status === 'CONFIRMED' ? 'Đã hủy đặt phòng và gửi yêu cầu hoàn tiền.' : 'Đã hủy đơn đặt phòng.');
      } else {
        // A previous create may have succeeded even if its response never arrived.
        let existingId = reviewId;
        if (!existingId && verifyBeforeCreate.current) {
          existingId = (await stayApi.getBookingReview(booking.id, token))?.id ?? '';
        }
        if (existingId) {
          await stayApi.updateReview(existingId, rating, comment.trim(), token);
        } else {
          verifyBeforeCreate.current = true;
          await stayApi.createReview(accommodationId, booking.id, rating, comment.trim(), token);
        }
        finished('Đã lưu đánh giá.');
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Chưa thể lưu thay đổi.');
    } finally {
      saving.current = false; setBusy(false);
    }
  };
  const closeWhenIdle = () => { if (!saving.current) close(); };
  const canSubmit = ready && !busy && (action.type === 'cancel' || (!!rating && !!(reviewId || accommodationId)));
  return <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={closeWhenIdle}>
    <KeyboardAvoidingView style={[styles.modalBackdrop, styles.dialogScrim, { paddingTop: insets.top, paddingBottom: insets.bottom }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled={Platform.OS !== 'web'}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalCenter}>
        <View accessibilityViewIsModal style={[styles.modalCard, styles.manageCard]}>
          <Text accessibilityRole="header" style={styles.manageTitle}>
            {action.type === 'cancel'
              ? (booking.status === 'CONFIRMED' ? 'Hủy đặt phòng & gửi yêu cầu hoàn tiền' : 'Hủy đơn đặt phòng?')
              : reviewId ? 'Sửa đánh giá' : 'Đánh giá kỳ lưu trú'}
          </Text>
          <Text style={styles.manageDescription}>{snapshotTitle(booking)}</Text>
          {action.type === 'cancel' ? <View style={styles.cancelInfo}>
            <Text style={styles.cancelInfoLabel}>Tổng giá trị đơn</Text><Text style={styles.cancelInfoValue}>{formatVnd(booking.totalPrice)}</Text>
            {booking.status === 'CONFIRMED' && (
              <Text style={[styles.cancelInfoLabel, { marginTop: 6 }]}>
                Đơn đã thanh toán và chưa tới ngày nhận phòng. Khi xác nhận hủy, phòng sẽ được mở lại và hệ thống tự động tạo hồ sơ yêu cầu hoàn tiền để Quản trị viên đối soát và hoàn trả.
              </Text>
            )}
          </View> : ready ? <>
            {!reviewId && properties.size > 1 && <View style={dialogStyles.propertyList}>
              <Text style={styles.reviewFieldLabel}>Chọn chỗ ở để đánh giá</Text>
              {[...properties].map(([id, name]) => <Pressable key={id} accessibilityRole="radio" aria-checked={id === accommodationId} accessibilityState={{ checked: id === accommodationId }}
                disabled={busy} style={styles.reviewAction} onPress={() => setAccommodationId(id)}>
                <Text style={styles.reviewActionText}>{id === accommodationId ? '✓ ' : ''}{name}</Text></Pressable>)}
            </View>}
            {!reviewId && !accommodationId ? <LiveMessage text="Đơn này thiếu thông tin chỗ ở để gửi đánh giá." /> : <>
              <View style={styles.ratingBlock}><View style={styles.ratingHeader}><Text style={styles.reviewFieldLabel}>Điểm đánh giá</Text>
                <Text style={styles.ratingHint}>{rating > 0 ? `${rating} / 5` : 'Chọn số sao'}</Text></View>
                <View style={styles.stars}>{[1, 2, 3, 4, 5].map((value) =>
                  <Pressable key={value} accessibilityRole="radio" accessibilityLabel={`${value} sao`} aria-checked={rating === value} accessibilityState={{ checked: rating === value }}
                    disabled={busy} onPress={() => setRating(value)} style={styles.starButton}>
                    <Star size={21} color={COLORS.starGold} fill={value <= rating ? COLORS.starGold : 'none'} />
                  </Pressable>)}</View>
              </View>
              <Text style={styles.reviewFieldLabel}>Nhận xét (không bắt buộc)</Text>
              <View style={styles.commentField}><TextInput accessibilityLabel="Nhận xét" multiline editable={!busy} maxLength={2000} value={comment}
                onChangeText={setComment} style={styles.commentInput} placeholder="Chia sẻ trải nghiệm lưu trú" placeholderTextColor={COLORS.textMuted} /></View>
            </>}
          </> : !error && <LiveMessage loading text="Đang tải đánh giá…" />}
          {!!error && <LiveMessage text={error} />}
          {action.type === 'review' && !ready && !!error && <LiveButton secondary title="Thử tải lại đánh giá" onPress={() => setAttempt((n) => n + 1)} />}
          {ready && <Pressable accessibilityRole="button" disabled={!canSubmit} accessibilityState={{ disabled: !canSubmit }}
            style={[action.type === 'cancel' ? styles.dangerButton : styles.submitButton, !canSubmit && dialogStyles.disabled]} onPress={() => void submit()}>
            <Text style={action.type === 'cancel' ? styles.dangerText : styles.submitText}>
              {busy ? 'Đang xử lý…' : action.type === 'cancel' ? (booking.status === 'CONFIRMED' ? 'Hủy đặt phòng & gửi yêu cầu hoàn tiền' : 'Xác nhận hủy') : 'Lưu đánh giá'}</Text></Pressable>}
          <Pressable accessibilityRole="button" disabled={busy} onPress={closeWhenIdle} style={styles.dialogCancelButton}>
            <Text style={styles.dialogCancelText}>{action.type === 'cancel' ? 'Giữ đơn đặt phòng' : 'Đóng'}</Text></Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </Modal>;
}

const dialogStyles = StyleSheet.create({ disabled: { opacity: 0.45 }, propertyList: { gap: 8 } });
