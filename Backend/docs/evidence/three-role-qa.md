# Kiểm thử ba vai trò: Customer, Admin và Partner

## Chạy lại trên máy

Từ thư mục gốc, chạy `bash dev.sh`. App dùng backend local; Booking.com và Agoda vẫn dùng mock; thanh toán đi qua SePay sandbox chính thức.

Khi dịch vụ đã sẵn sàng, mở terminal khác và chạy:

```bash
python3 scripts/test-three-roles.py
```

Lệnh kiểm thử tạo bốn tài khoản QA mới và dữ liệu riêng trong `stayfinder_demo`, kiểm tra API thật và gửi một giao dịch SePay sandbox. Không xóa dữ liệu demo cũ. Thông tin đăng nhập phục vụ kiểm thử nằm trong `.local/stayfinder/qa-roles.json` với quyền `0600`; không đưa file này vào Git hoặc báo cáo. Báo cáo HTTP đã loại thông tin nhạy cảm nằm tại `.local/stayfinder/qa-three-roles-report.json`.

## Chức năng đã nối

- Partner sửa/ngừng chỗ ở, sửa/tạm đóng phòng; chỉnh sửa giữ ảnh phụ, tiện ích và tọa độ hiện có.
- Partner xem đơn, thanh toán và hoãn tự động hoàn tất theo giới hạn backend; dữ liệu có phân quyền chủ sở hữu.
- Reviews có phân trang, thống kê thật và một phản hồi có thể sửa. Review bị ẩn không xuất hiện công khai và không cho sửa phản hồi trong lúc ẩn.
- Promotions có chỗ ở áp dụng, số lượt đã dùng/đang giữ, hạn dùng theo giờ Việt Nam, bật/tắt và kiểm tra phiên bản.
- Checkout lấy báo giá server và hiển thị riêng từng khoản giảm; đơn đã giữ lưu nguyên giá trong thời hạn thanh toán.

Mã Partner giảm phần trăm trước, làm tròn xuống đến đồng, rồi trừ voucher đổi điểm. Cả hai điều kiện đơn tối thiểu tính theo giá gốc. Ví dụ: 1.000.000 ₫ − 20% − 100.000 ₫ = 700.000 ₫; voucher yêu cầu đơn từ 900.000 ₫ vẫn hợp lệ. Tổng phải lớn hơn 0. Hủy/hết hạn trả lượt giữ; callback lặp không dùng thêm lượt. Lượt đã dùng không được trả khi hoàn tiền.

## Phân biệt dữ liệu kiểm thử

- Thanh toán chính: giao dịch mô phỏng do SePay sandbox phát hành, qua relay và webhook vào backend, kiểm tra đơn cùng doanh thu thật trong database local.
- Điểm mở đầu QA và đơn đã hoàn tất dùng để kiểm tra review: fixture, được ghi rõ trong báo cáo HTTP.
- Hoàn tất lưu trú, cộng điểm, hạn giữ và các cuộc đua webhook: kiểm thử PostgreSQL với đồng hồ kiểm soát, không suy ra đã chờ một kỳ lưu trú thật.
- Android/iOS native: chưa kiểm chứng trong đợt này; kiểm thử giao diện tập trung web desktop và kích thước điện thoại.

## Kết quả kiểm chứng ngày 04/12/2026

| Kiểm tra | Kết quả |
|---|---|
| Frontend typecheck | PASS |
| `npm test` trong Frontend | 16/16 file test PASS, gồm API, checkout, mock comparison và biểu mẫu Partner |
| Backend unit theo phạm vi booking/promotion/rewards/reviews | 47/47 PASS |
| PostgreSQL integration | 35/35 PASS; 3 test review chạy lại sau khi bổ sung phản hồi vào màn Admin đều PASS |
| Regression migration | 10/10 PASS, gồm nâng cấp đơn cũ có voucher và chạy migration lặp |
| OpenAPI đồng bộ với controller/DTO | PASS |
| HTTP Customer → Admin → Partner | 11/11 kịch bản PASS |
| Chromium mobile 390×844 / desktop 1280×900 | PASS các luồng Customer, Partner A/B và Admin bên dưới |
| Khởi động lại bằng `dev.sh` | PASS: ba vai trò đăng nhập, giá/trạng thái đơn, quota và review giữ nguyên; biên nhận và đơn hủy đọc lại qua UI |

Giao dịch sandbox của đợt HTTP QA:

- Booking: `adce2a96-ca24-4cab-87e6-e209886008c3`.
- Payment: `d27c4b10-b866-4bef-82c2-caab02564f18`.
- Tiền phòng: 1.000.000 ₫; giảm Partner: 200.000 ₫; voucher đổi điểm: 100.000 ₫.
- Thanh toán: **700.000 ₫**; trạng thái sau webhook: **CONFIRMED**.
- Doanh thu Partner và mức tăng doanh thu Admin khớp 700.000 ₫.

Rà soát độc lập phát hiện dòng giá mỗi đêm có thể cũ hơn tổng báo giá khi Partner vừa đổi giá. Đã sửa để lấy giá mỗi đêm từ cùng báo giá server. Không dùng báo cáo của lần chạy cũ để kết luận cho mã nguồn mới.

## Bằng chứng giao diện và lưu dữ liệu

| Hai nguồn trả giá | Agoda chưa trả giá | Báo giá sau mã Partner |
|---|---|---|
| ![Booking và Agoda trả giá cho cùng phòng, cùng ngày](price-comparison-ready.png) | ![Agoda chưa trả giá, Booking vẫn có giá](price-comparison-agoda-pending.png) | ![Báo giá 800.000 đồng sau giảm Partner](checkout-promotion.png) |

| Vai trò | Luồng đã kiểm tra qua Chromium |
|---|---|
| Customer, mobile | Đăng nhập, hồ sơ, yêu thích, Home → Search → chỗ ở/phòng đúng ngày và khách; giá Booking/Agoda mock và Agoda timeout; áp mã, giữ/hủy đơn; sửa review 4 sao rồi đọc lại; biên nhận 700.000 ₫; chặn truy cập Admin |
| Partner A, desktop | Dashboard, phòng chính; sửa phòng/chỗ ở phụ; sửa và tải lại phản hồi; tạo/tạm dừng mã rồi đọc lại; chi tiết thanh toán đúng hai khoản giảm |
| Partner B, mobile | Không thấy phòng/review của Partner A; bị chặn màn Admin |
| Admin, desktop | Thống kê, tìm tài khoản; xem phản hồi Partner, ẩn/hiện đúng review; bị chặn màn Partner |
| Customer sau restart, desktop | Đăng nhập mới, biên nhận CONFIRMED 700.000 ₫ và đơn UI đã hủy vẫn tồn tại |

Đơn tạo và hủy bằng UI: `98287636-9785-4981-ba51-d81d590e9ecb`, giá 800.000 ₫ sau mã Partner. Không gửi thêm giao dịch sandbox cho đơn này.

Artifacts local đã loại credentials:

- `.local/stayfinder/qa-three-roles-report.json`: 11 kịch bản HTTP.
- `.local/stayfinder/qa-restart-report.json`: đối chiếu bản ghi trước/sau restart.
- `.local/stayfinder/qa-ui/role-ui-564bc531e271.json`: kiểm thử giao diện.
- Cùng thư mục `qa-ui`: `customer-compare-both.png`, `customer-compare-timeout.png`, `customer-promo-quote.png`, `partner-kpi.png`, `admin-revenue.png`.

Các lớp kiểm tra tự động gồm `npm run typecheck`, 16 file test frontend (lượt cuối chạy tuần tự bằng `node --experimental-default-type=module --test --test-concurrency=1`), `BackendIntegrationTest`, `PartnerReviewIntegrationTest`, `BookingServiceTest`, `BookingLifecycleServiceTest`, `BookingPaymentLockTest`, `BookingPricingTest`, `BookingPromotionsTest`, `RewardsServiceTest`, `PartnerReviewServiceTest`, `ReviewServiceTest` và `Backend/scripts/test-migrations.py`. Maven dùng Java 21 và Mockito javaagent; integration chạy trên database riêng `stayfinder_test`, không reset database demo.

Một phiên dịch vụ kết thúc có trật tự giữa lượt kiểm tra đầu; các bước Customer đã được chạy lại sau khi mở dịch vụ. Lần restart chủ động cuối đã được xác minh bằng cả API và UI. Dữ liệu QA được giữ để xem lại; các dịch vụ thử nghiệm đã dừng sau khi kiểm tra xong.
