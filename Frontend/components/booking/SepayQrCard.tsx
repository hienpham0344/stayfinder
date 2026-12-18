import React, { useMemo, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { AppText as Text } from '../ui/AppText';
import { useAppNotice } from '../ui/AppNotice';
import { COLORS, RADII, TYPOGRAPHY } from '../../constants/tokens';
import type { ApiPayment } from '../../services/api';
import { buildSepayQrPayload, encodeQrMatrix, qrMatrixToSvgPath } from '../../utils/qrCode';
import { formatVnd } from '../live/LiveUi';

async function copyTextToClipboard(value: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const area = document.createElement('textarea');
      area.value = value;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.focus();
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    }
  } catch {
    return false;
  }
  return false;
}

export function QrCodeSvg({ value, size = 204 }: { value: string; size?: number }) {
  const { viewBoxSize, path } = useMemo(() => qrMatrixToSvgPath(encodeQrMatrix(value), 4), [value]);
  return (
    <View style={[s.qrFrame, { width: size, height: size }]} accessibilityLabel="Mã QR chuyển khoản SePay">
      <Svg width={size} height={size} viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}>
        <Rect x={0} y={0} width={viewBoxSize} height={viewBoxSize} fill="#FFFFFF" />
        <Path d={path} fill="#000000" />
      </Svg>
    </View>
  );
}

export function SepayQrCard({ payment }: { payment: ApiPayment }) {
  const notify = useAppNotice();
  const [copiedKey, setCopiedKey] = useState<'account' | 'amount' | 'code' | null>(null);
  const [remoteImgLoaded, setRemoteImgLoaded] = useState(false);
  const [remoteImgFailed, setRemoteImgFailed] = useState(false);

  const qrPayload = useMemo(() => buildSepayQrPayload({
    accountNumber: payment.receivingAccountNumber,
    amount: payment.amount,
    paymentCode: payment.paymentCode,
    bankCode: payment.receivingBankCode,
  }), [payment.receivingAccountNumber, payment.amount, payment.paymentCode, payment.receivingBankCode]);

  const remoteUrl = payment.qrImageUrl?.trim() && /^https?:\/\//i.test(payment.qrImageUrl.trim())
    ? payment.qrImageUrl.trim()
    : null;

  const handleCopy = async (key: 'account' | 'amount' | 'code', label: string, rawValue: string) => {
    const ok = await copyTextToClipboard(rawValue);
    setCopiedKey(key);
    notify(ok ? `Đã sao chép ${label}: ${rawValue}` : `${label}: ${rawValue} (nhấn giữ để sao chép)`);
    setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 2200);
  };

  const exactAmountDigits = String(Math.round(payment.amount));

  return (
    <View style={s.card}>
      <Text style={s.title}>Quét mã QR hoặc chuyển khoản chính xác</Text>
      <Text style={s.subtitle}>
        Quét bằng ứng dụng ngân hàng hoặc sao chép đúng 3 thông tin bên dưới để hệ thống SePay tự động xác nhận.
      </Text>
      <View style={s.qrCenter}>
        {(!remoteUrl || remoteImgFailed || !remoteImgLoaded) && <QrCodeSvg value={qrPayload} size={204} />}
        {remoteUrl && !remoteImgFailed && (
          <Image
            source={{ uri: remoteUrl }}
            accessibilityLabel="Ảnh mã QR VietQR SePay"
            onLoad={() => setRemoteImgLoaded(true)}
            onError={() => { setRemoteImgFailed(true); setRemoteImgLoaded(false); }}
            style={remoteImgLoaded ? s.remoteQrVisible : s.remoteQrPreload}
          />
        )}
        <Text style={s.qrHint}>
          {remoteUrl && remoteImgLoaded && !remoteImgFailed ? 'Mã VietQR SePay' : 'Mã QR ngoại tuyến chuẩn ISO/VietQR'}
          {payment.receivingBankCode ? ` · Ngân hàng ${payment.receivingBankCode}` : ''}
        </Text>
      </View>

      <View style={s.rows}>
        <View style={s.row}>
          <View style={s.rowCopy}>
            <Text style={s.fieldLabel}>Tài khoản nhận{payment.receivingBankCode ? ` (${payment.receivingBankCode})` : ''}</Text>
            <Text selectable style={s.fieldValue}>{payment.receivingAccountNumber}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sao chép số tài khoản"
            onPress={() => void handleCopy('account', 'số tài khoản', payment.receivingAccountNumber)}
            style={[s.copyBtn, copiedKey === 'account' && s.copyBtnActive]}
          >
            <Text style={[s.copyText, copiedKey === 'account' && s.copyTextActive]}>
              {copiedKey === 'account' ? 'Đã chép ✓' : 'Sao chép'}
            </Text>
          </Pressable>
        </View>

        <View style={s.row}>
          <View style={s.rowCopy}>
            <Text style={s.fieldLabel}>Số tiền chính xác</Text>
            <Text selectable style={s.fieldValue}>{formatVnd(payment.amount)} ({exactAmountDigits})</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sao chép số tiền chính xác"
            onPress={() => void handleCopy('amount', 'số tiền', exactAmountDigits)}
            style={[s.copyBtn, copiedKey === 'amount' && s.copyBtnActive]}
          >
            <Text style={[s.copyText, copiedKey === 'amount' && s.copyTextActive]}>
              {copiedKey === 'amount' ? 'Đã chép ✓' : 'Sao chép'}
            </Text>
          </Pressable>
        </View>

        <View style={s.row}>
          <View style={s.rowCopy}>
            <Text style={s.fieldLabel}>Nội dung chuyển khoản (Mã thanh toán)</Text>
            <Text selectable style={[s.fieldValue, s.codeHighlight]}>{payment.paymentCode}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sao chép mã thanh toán"
            onPress={() => void handleCopy('code', 'mã thanh toán', payment.paymentCode)}
            style={[s.copyBtn, copiedKey === 'code' && s.copyBtnActive]}
          >
            <Text style={[s.copyText, copiedKey === 'code' && s.copyTextActive]}>
              {copiedKey === 'code' ? 'Đã chép ✓' : 'Sao chép'}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginTop: 12, padding: 16, borderRadius: RADII.md, backgroundColor: COLORS.bgSurface, borderWidth: 1, borderColor: COLORS.borderLight, gap: 12 },
  title: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 18, lineHeight: 24 },
  subtitle: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, lineHeight: 19 },
  qrCenter: { alignItems: 'center', justifyContent: 'center', paddingVertical: 8, gap: 8 },
  qrFrame: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.borderControl, backgroundColor: '#FFFFFF' },
  remoteQrVisible: { width: 204, height: 204, borderRadius: 12, borderWidth: 1, borderColor: COLORS.borderControl, backgroundColor: '#FFFFFF' },
  remoteQrPreload: { width: 1, height: 1, opacity: 0, position: 'absolute' },
  qrHint: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16, textAlign: 'center' },
  rows: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: COLORS.borderMuted },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  fieldLabel: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 16 },
  fieldValue: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 15, lineHeight: 21 },
  codeHighlight: { color: COLORS.primary },
  copyBtn: { minHeight: 44, minWidth: 96, paddingHorizontal: 14, borderRadius: RADII.full, borderWidth: 1, borderColor: COLORS.primary, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bgSurface },
  copyBtnActive: { backgroundColor: COLORS.primary },
  copyText: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13, lineHeight: 18 },
  copyTextActive: { color: COLORS.onPrimary },
});
