import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { COLORS } from '../../constants/tokens';
import { ApiError } from '../../services/api';
import { fetchReceipt, saveReceipt } from '../../services/paymentReceipt';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';

export function ReceiptButton({ bookingId, token }: { bookingId: string; token: string }) {
  const active = useRef<AbortController | null>(null);
  const [preview, show] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    show('');
    setBusy(false);
    setMessage('');
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [bookingId, token]);

  async function download(viewOnly = false) {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    setBusy(true);
    setMessage('');
    try {
      const receipt = await fetchReceipt(bookingId, token, request.signal);
      if (viewOnly) {
        if (!request.signal.aborted) show(receipt.content);
        return;
      }
      const result = await saveReceipt(receipt, request.signal);
      if (result && !request.signal.aborted) setMessage(result);
    } catch (error) {
      if (request.signal.aborted) return;
      if (error instanceof ApiError) {
        setMessage(
          error.code === 'PAYMENT_NOT_FOUND' ? 'Chưa ghi nhận thanh toán cho đơn này.' : error.message,
        );
      } else {
        setMessage('Chưa lưu biên lai. Bạn có thể thử lại.');
      }
    } finally {
      if (active.current === request) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <View style={{ gap: 8 }}>
      <Button
        title={preview ? 'Đóng biên lai' : 'Xem biên lai'}
        variant="secondary"
        fullWidth
        disabled={busy}
        onPress={() => (preview ? show('') : void download(true))}
      />
      {!!preview && (
        <View style={{ padding: 16, backgroundColor: '#FAF7F1', borderRadius: 14, gap: 14 }}>
          <AppText selectable style={{ color: '#27231F', fontSize: 14, lineHeight: 22 }}>
            {preview}
          </AppText>
          {typeof window !== 'undefined' && typeof window.print === 'function' && (
            <Button
              title="In hoặc lưu PDF"
              onPress={() => {
                const page = window.open('', '_blank');
                if (!page) {
                  setMessage('Cho phép mở cửa sổ in trong trình duyệt.');
                  return;
                }
                page.opener = null;
                page.document.title = 'StayFinder - ' + bookingId;
                const article = page.document.createElement('article');
                article.style.cssText =
                  'white-space:pre-wrap;font:15px/1.7 Arial;color:#26231f;margin:32px;overflow-wrap:anywhere';
                article.textContent = preview;
                page.document.body.appendChild(article);
                page.print();
              }}
            />
          )}
        </View>
      )}
      <Button
        title="Tải biên lai (.txt)"
        variant="outline"
        fullWidth
        loading={busy}
        disabled={busy || !bookingId || !token}
        onPress={() => void download()}
      />
      <AppText accessibilityLiveRegion="polite" style={{ color: COLORS.textSecondary, textAlign: 'center' }}>
        {message || 'Biên lai thanh toán không phải hóa đơn thuế.'}
      </AppText>
    </View>
  );
}
