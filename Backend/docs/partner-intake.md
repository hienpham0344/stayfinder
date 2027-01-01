# Cấp tài khoản đối tác

## Cấu hình

Áp dụng migration 012 bằng Backend/scripts/migrate-database.py trên PostgreSQL đã có các migration trước. Backend cần quyền đọc và ghi hai bảng partner_applications và partner_evidence. Không cấp quyền trực tiếp cho client Supabase. Bản này lưu hai ảnh trong PostgreSQL, mỗi ảnh JPG hoặc PNG tối đa 2 MB.

Cấu hình các biến môi trường của tiến trình backend trước khi khởi động.

- RESEND_API_KEY là khóa gửi thư Resend. Chỉ cấu hình ở backend.
- PARTNER_MAIL_FROM là địa chỉ người gửi thuộc tên miền đã xác minh.
- PARTNER_WEB_URL là địa chỉ web HTTPS không có dấu / cuối, ví dụ https://stay.example.org. Khi phát triển có thể dùng http://localhost:8081 trên cùng máy. Web phải phục vụ đường dẫn /auth/demo.
- Ở frontend đặt EXPO_PUBLIC_API_BASE_URL trỏ đến backend và khởi động lại Expo. Nếu thiếu biến này, form chỉ chạy bản xem trước.

Hệ thống lưu lịch gửi ở mail_due. Nếu thiếu cấu hình, thư chờ trong cơ sở dữ liệu. Khi gửi lỗi, worker thử lại sau 5 phút. Mỗi hồ sơ chỉ giữ thông báo mới nhất. Liên kết mới thay thế liên kết cũ. Liên kết kích hoạt có hạn 24 giờ và dùng một lần. Liên kết xem hoặc bổ sung có hạn 30 ngày. Yêu cầu cấp lại qua email sau ít nhất 5 phút. Hệ thống không gửi mật khẩu.

## Kiểm tra thủ công với dữ liệu mẫu

1. Dùng email thử nghiệm chưa có tài khoản. Mở Đăng ký, chọn Đối tác lưu trú, nhập thông tin, tải hai ảnh mẫu, xem lại và gửi. Kiểm tra hồ sơ PENDING có user_id rỗng và không có dòng users mới. Thử gửi trùng.
2. Mở liên kết xác nhận trong cửa sổ riêng. Kiểm tra mã hồ sơ, tên, ngày và trạng thái. Tài khoản khách không được truy cập API xem ảnh của Admin.
3. Vào Admin, Kiểm duyệt, Hồ sơ đối tác. Xem ảnh, nhập nội dung và yêu cầu bổ sung. Mở email mới, sửa thông tin, đính kèm lại hai ảnh và gửi. Hồ sơ phải giữ nguyên mã. Kiểm tra riêng trường hợp từ chối không tạo tài khoản.
4. Phê duyệt hồ sơ đang chờ. Kiểm tra chỉ có một tài khoản PARTNER chưa kích hoạt. Thử quyết định lần hai từ tab cũ. Kiểm tra liên kết xem cũ không kích hoạt được.
5. Mở email cấp tài khoản, đặt mật khẩu và đăng nhập. Kiểm tra vào Dashboard Partner, thử dùng lại liên kết đã sử dụng và liên kết hết hạn. Kiểm tra đăng ký khách hàng vẫn hoạt động độc lập.

## Giới hạn

Chọn tệp hiện hỗ trợ trình duyệt web. Người duyệt kiểm tra thủ công các thông tin và ảnh, chưa kết nối cơ sở dữ liệu đăng ký kinh doanh. Ảnh chưa có cơ chế tự xóa theo thời hạn. Chỉ dùng dữ liệu mẫu trước khi thiết lập quy trình lưu giữ giấy tờ và kiểm tra triển khai.
