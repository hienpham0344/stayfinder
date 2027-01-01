const messages: Record<string, string> = {
  MAIL_UNAVAILABLE: 'Dịch vụ email chưa sẵn sàng. Vui lòng thử lại sau.',
  RESET_LINK_INVALID: 'Liên kết đã hết hạn, đã dùng hoặc được thay thế. Hãy yêu cầu liên kết mới.',
  VALIDATION_ERROR: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra các trường đã nhập.',
  UNAUTHORIZED: 'Vui lòng đăng nhập lại để tiếp tục.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  USER_NOT_FOUND: 'Không tìm thấy tài khoản.',
  ACCOMMODATION_NOT_FOUND: 'Chỗ ở này không còn khả dụng.',
  ROOM_NOT_AVAILABLE: 'Phòng không còn trống. Vui lòng chọn phòng hoặc ngày khác.',
  PROMOTION_NOT_AVAILABLE: 'Mã ưu đãi không còn hiệu lực hoặc không áp dụng cho đơn này.',
  DISCOUNT_EXCEEDS_TOTAL: 'Giá trị ưu đãi phải nhỏ hơn tổng tiền đơn đặt phòng.',
  BOOKING_NOT_FOUND: 'Không tìm thấy đơn đặt phòng.',
  BOOKING_INVALID_STATE: 'Trạng thái đơn đã thay đổi. Vui lòng kiểm tra lại.',
  BOOKING_SNAPSHOT_REQUIRED: 'Chưa thể tạo đơn lúc này. Vui lòng thử lại sau.',
  PAYMENT_NOT_FOUND: 'Chưa tìm thấy thông tin thanh toán. Vui lòng kiểm tra lại trạng thái.',
  DUPLICATE_RESOURCE: 'Thông tin này đã tồn tại. Vui lòng kiểm tra lại.',
  CONCURRENT_UPDATE: 'Dữ liệu vừa thay đổi. Vui lòng tải lại trước khi tiếp tục.',
  TOO_MANY_REQUESTS: 'Bạn thao tác quá nhanh. Vui lòng đợi một lúc rồi thử lại.',
  RESOURCE_CONFLICT: 'Thao tác không phù hợp với trạng thái hiện tại. Vui lòng tải lại.',
  PAYMENT_INTAKE_UNAVAILABLE: 'Thanh toán tạm thời gián đoạn. Vui lòng kiểm tra trạng thái đơn trước khi thử lại.',
  PAYMENT_CASE_INVALID_STATE: 'Trạng thái xử lý thanh toán đã thay đổi. Vui lòng tải lại.',
  PAYMENT_RECONCILIATION_DISABLED: 'Chưa thể đối soát thanh toán lúc này.',
  RESOURCE_NOT_FOUND: 'Không tìm thấy nội dung này.',
  METHOD_NOT_ALLOWED: 'Thao tác này hiện không được hỗ trợ.',
  UNSUPPORTED_MEDIA_TYPE: 'Định dạng dữ liệu gửi lên chưa được hỗ trợ.',
  INTERNAL_SERVER_ERROR: 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.',
};

export function apiErrorMessage(status: number, code?: string, path = ''): string {
  if (status === 401 && path === '/api/auth/login') return 'Email hoặc mật khẩu không đúng.';
  if (code && messages[code]) return messages[code];
  if (status === 0) return 'Không thể kết nối tới StayFinder. Vui lòng kiểm tra kết nối và thử lại.';
  if (status === 401) return messages.UNAUTHORIZED;
  if (status === 403) return messages.FORBIDDEN;
  if (status === 404) return messages.RESOURCE_NOT_FOUND;
  if (status === 405) return messages.METHOD_NOT_ALLOWED;
  if (status === 409) return messages.CONCURRENT_UPDATE;
  if (status === 415) return messages.UNSUPPORTED_MEDIA_TYPE;
  if (status === 429) return messages.TOO_MANY_REQUESTS;
  if (status >= 500) return messages.INTERNAL_SERVER_ERROR;
  if (status === 400 || status === 422) return messages.VALIDATION_ERROR;
  return 'Chưa thể hoàn tất thao tác. Vui lòng thử lại.';
}
