# StayFinder · FR-ACC-01 đến FR-ACC-03

## Chạy bản kết nối API

Dùng PostgreSQL đã áp dụng migration theo Backend/scripts/migrate-database.py, gồm 011 đến 013. Đặt RESEND_API_KEY, PARTNER_MAIL_FROM và PARTNER_WEB_URL cho backend. Hai biến có tiền tố PARTNER cũng được dùng cho email tài khoản. URL cần là địa chỉ web HTTPS có thể mở được trên thiết bị nhận email, hoặc http://localhost:8081 khi chạy cục bộ cùng máy. Đặt EXPO_PUBLIC_API_BASE_URL cho Expo rồi khởi động lại. Không đưa khóa gửi thư vào frontend.

POST /api/auth/register hiện trả result=true sau khi nhận đăng ký chờ xác minh, không trả phiên. Client cũ cần cập nhật. Khi thiếu cấu hình email, yêu cầu đăng ký và gửi thư trả MAIL_UNAVAILABLE. Gửi thư chạy nền, lỗi nhà cung cấp được thử lại sau 60 giây. Bản xem trước Expo không gửi thư.

## Quy tắc và đường kiểm tra thủ công

Các bước dưới đây là kịch bản kiểm tra, chưa phải kết quả nghiệm thu. Dùng dữ liệu thử nghiệm riêng.

### FR-ACC-01 · Quên mật khẩu

- Tại Đăng nhập chọn Quên mật khẩu. Thử email có và không có tài khoản, kể cả tài khoản bị vô hiệu hóa. Phản hồi yêu cầu hợp lệ phải giống nhau. Chỉ tài khoản đang hoạt động nhận email.
- Thử gửi lại trước và sau 60 giây. Sau khi yêu cầu mới được chấp nhận, mở liên kết cũ và thử lưu mật khẩu. Kiểm tra liên kết đã quá 15 phút và hai yêu cầu đồng thời dùng cùng mã. Tối đa một lần lưu thành công.
- Đăng nhập ở hai thiết bị. Đặt lại mật khẩu trên web. Phiên cũ phải bị từ chối khi gọi API. Mật khẩu cũ không đăng nhập được. Lặp lại với ba vai trò.

### FR-ACC-02 · Xác minh email

- Đăng ký khách hàng. Trước xác minh chỉ có pending_signups. Mở liên kết từ email và nhập lại mật khẩu đăng ký. Sai mật khẩu không tạo tài khoản. Sau xác minh có một tài khoản CUSTOMER và cần đăng nhập lại.
- Mã có hạn 30 phút, chỉ dùng một lần. Thử gửi lại sau 60 giây. Mã cũ và mã đặt lại mật khẩu không dùng thay cho mã xác minh. Dữ liệu chờ được dọn định kỳ sau 24 giờ từ yêu cầu gần nhất.
- Đối tác dùng liên kết kích hoạt riêng khi Admin duyệt. Các tài khoản có sẵn không bị yêu cầu xác minh lại.

### FR-ACC-03 · Hết phiên khi đặt phòng

- Từ thông tin khách, thanh toán chưa tạo đơn, đơn đang giữ và xác nhận đơn, tạo tình huống API trả 401. Đăng nhập lại cùng tài khoản trong 30 phút ở cùng phiên ứng dụng. So sánh bước, phòng, ngày và số khách. Đơn đã tạo phải được đọc lại theo mã và quyền sở hữu.
- Kiểm tra khi phòng đã bán, giá thay đổi, đơn hết hạn và khi đăng nhập bằng tài khoản khác. Không tự gửi lại yêu cầu tạo đơn hoặc trả tiền. Voucher và mã ưu đãi phải chọn lại. Bản nháp chỉ nằm trong bộ nhớ, tải lại trang hoặc đóng ứng dụng sẽ mất bản nháp. Thời hạn này không kéo dài thời gian giữ phòng.
