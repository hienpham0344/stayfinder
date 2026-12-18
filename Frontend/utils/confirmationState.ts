export type DemoConfirmationVariant = 'confirmed' | 'pending' | 'cancelled' | 'missing';

export function deriveDemoConfirmationState(booking: { status?: string } | null | undefined): {
  variant: DemoConfirmationVariant;
  title: string;
  subtitle: string;
  badgeText: string;
} {
  if (!booking) {
    return {
      variant: 'missing',
      title: 'Không tìm thấy đơn đặt phòng',
      subtitle: 'Vui lòng chọn một đơn hợp lệ từ danh sách đặt phòng.',
      badgeText: 'Không có đơn',
    };
  }
  const normalized = (booking.status ?? '').trim().toLowerCase();
  if (normalized === 'cancelled') {
    return {
      variant: 'cancelled',
      title: 'Đặt phòng đã bị hủy',
      subtitle: 'Đơn đặt phòng này đã bị hủy. Không có hiệu lực nhận phòng.',
      badgeText: 'Đã hủy ✕',
    };
  }
  if (normalized === 'pending') {
    return {
      variant: 'pending',
      title: 'Đang chờ xác nhận thanh toán',
      subtitle: 'Đơn giữ chỗ đang chờ hoàn tất thanh toán trước thời hạn.',
      badgeText: 'Chờ thanh toán',
    };
  }
  return {
    variant: 'confirmed',
    title: 'Đã xác nhận đặt phòng',
    subtitle: 'Chế độ Demo ngoại tuyến · Đơn thử nghiệm chỉ lưu trong phiên này, không phát sinh giao dịch thật.',
    badgeText: 'Đã xác nhận ✓',
  };
}
