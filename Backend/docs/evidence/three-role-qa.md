# Kiểm thử ba vai trò: Customer, Partner và Admin

## Chạy lại trên máy

Từ thư mục gốc, chạy `bash dev.sh` (hoặc `bash dev.sh --no-open`). Trình khởi chạy bật đầy đủ **6 tiến trình cục bộ**:

1. `PostgreSQL 16` (`127.0.0.1:49516`, database `stayfinder_demo`, tự động chạy migration `000..010` và dữ liệu mẫu `scripts/dev-seed.sql`).
2. `Booking.com Mock Server` (`127.0.0.1:8091`).
3. `Agoda Mock Server` (`127.0.0.1:8092`).
4. `StayFinder Backend API` (`127.0.0.1:49517`, kết nối trực tiếp hai nguồn OTA mock và SePay sandbox).
5. `SePay Sandbox SSE Relay + Trang mô phỏng thanh toán` (`127.0.0.1:49518`).
6. `Expo Web` (`127.0.0.1:49519`).

Dữ liệu mẫu `scripts/dev-seed.sql` tạo sẵn ba tài khoản demo (`customer.demo@stayfinder.local`, `partner.demo@stayfinder.local`, `admin.demo@stayfinder.local`), hai chỗ nghỉ đã duyệt (`River Hotel · Demo`, `Azure Villa · Demo`), mã ưu đãi đối tác `RIVER15` (giảm 15% cho đơn từ 500.000 ₫), và đơn `COMPLETED` `de000000-0000-4000-8000-000000000503` để kiểm chứng ngay luồng đánh giá và phản hồi.

Khi 6 dịch vụ đã sẵn sàng, chạy kịch bản kiểm thử HTTP ba vai trò:

```bash
python3 scripts/test-three-roles.py
```

Kịch bản tạo tài khoản QA độc lập trong `stayfinder_demo`, không xóa dữ liệu demo có sẵn, lưu khóa phiên cục bộ tại `.local/stayfinder/qa-roles.json` (`0600`, gitignored) và ghi báo cáo đã loại thông tin nhạy cảm tại `.local/stayfinder/qa-three-roles-report.json`.

## Chức năng đã nối và kiểm chứng

- **Khám phá, gợi ý & tìm kiếm**: Trang chủ hiển thị mục `"Gợi ý dành cho bạn"` từ `/api/recommendations` (cá nhân hóa theo lịch sử lưu trú khi đã đăng nhập); màn Tìm kiếm hỗ trợ lọc và sắp xếp giá trực tiếp.
- **So sánh giá phòng trực tiếp (`/price-comparison`)**: Backend gọi song song `Booking.com` (`:8091`) và `Agoda` (`:8092`), trả báo giá `STAYFINDER` trực tiếp cạnh hai nguồn OTA, đồng thời hỗ trợ hiển thị lỗi từng phần và nút `"Thử lại"` phục hồi trực tiếp khi một nhà cung cấp OTA tạm thời gián đoạn.
- **Khuyến mãi, điểm thưởng & thanh toán SePay sandbox**: Mã Partner giảm theo phần trăm trước (làm tròn xuống đến đồng), sau đó trừ voucher đổi điểm; cả hai điều kiện đơn tối thiểu tính trên tiền phòng gốc. Màn Checkout hiển thị chi tiết giảm giá và khung trợ giúp dẫn tới cổng mô phỏng SePay Sandbox (`:49518`).
- **Sổ cái thanh toán & chống trùng lặp webhook**: Mọi sự kiện `payment_in` có chữ ký HMAC hợp lệ từ SePay được ghi nhận nguyên tử vào sổ cái và trả HTTP `200` để tránh bão retry từ nhà cung cấp; các trường hợp lệch tiền (`UNDERPAID`), chuyển khoản muộn sau hủy/hết hạn (`LATE_PAYMENT`) hoặc chuyển khoản trùng (`DUPLICATE_PAYMENT`) được lưu vào `payment_anomalies` và không cộng trùng doanh thu.
- **Đánh giá, phản hồi & sổ cái quản trị**: Customer gửi đánh giá trên đơn `COMPLETED`, Partner phản hồi tại `/partner/reviews`, Admin kiểm duyệt review, quản lý tài khoản và đối soát toàn hệ thống tại tab **Đơn đặt & Thanh toán** (`/admin/bookings`).

## Kết quả kiểm chứng ngày 10/12/2026 (`commit fc5c261`)

| Hạng mục kiểm tra | Lệnh thực thi | Kết quả |
|---|---|---|
| MockServers (`agoda` + `booking`) | `bash MockServers/mvnw -f MockServers/pom.xml -B test` | **18/18 PASS** (`0` fail, `0` skip, `27.652 s`) |
| Regression migration (`000..010`) | `python3 Backend/scripts/test-migrations.py --output Backend/docs/evidence/migrations.json` | **10/10 PASS** (`3.208 s`) |
| Backend unit + PostgreSQL integration & race suite | `bash Backend/scripts/test-database.sh -B` (`VERIFY_MIGRATIONS=true`, `-Dstayfinder.integration=true`) | **321/321 PASS** trên **60** suite (`0` fail, `0` error, `0` skip, `76 s`) |
| Frontend unit & contract tests | `cd Frontend && npm test` | **76/76 PASS** (`0` fail, `0` skip, `4.52 s`) |
| Frontend TypeScript & Web bundle export | `cd Frontend && npm run typecheck && npx expo export --platform web --output-dir /tmp/stayfinder-web-export` | **PASS** (`0` lỗi type, xuất bundle sạch) |
| Kiểm thử đơn vị cổng thanh toán dev | `python3 -m unittest -v scripts/test-dev-payment.py` | **16/16 PASS** (`0.061 s`) |
| Đồng bộ hợp đồng OpenAPI | `python3 Backend/scripts/generate-openapi.py --check` | **PASS** (`OpenAPI spec is in sync`) |
| Luồng HTTP 3 vai trò + SePay sandbox thật | `python3 scripts/test-three-roles.py` | **14/14 kịch bản PASS** |
| Sổ cái SePay sandbox (hợp lệ, lặp, thiếu tiền, đơn hủy, đơn hết hạn) | Chạy thực tế qua `sepay webhook listen` → `:49517` | **4/4 nhóm PASS** (toàn bộ trả HTTP `200` intake, ghi nhận đúng anomaly) |
| Duyệt giao diện Chromium `1440×900` (toàn cửa sổ, không cắt cúp) | Headless Chromium trên `http://127.0.0.1:49519` | **5/5 luồng giao diện PASS** |

### Đối chiếu giao dịch SePay sandbox thực tế

1. **Đơn chồng ưu đãi trong `scripts/test-three-roles.py` (`runId: 017e5fb47615`)**:
   - Booking: `004c03f0-242f-4500-b082-ebc8b75a17d5` · Payment: `239f9981-87bc-49fe-a0e1-58d19e885a63`.
   - Tiền phòng: `1.000.000 ₫` − giảm Partner (20%): `200.000 ₫` − voucher đổi điểm: `100.000 ₫` = **`700.000 ₫`**.
   - Trạng thái sau webhook có chữ ký HMAC từ SePay sandbox: **`CONFIRMED`**, doanh thu Partner và mức tăng doanh thu Admin khớp đúng `700.000 ₫`.
2. **Đơn giao diện Web với mã `RIVER15` (3 đêm tại `River Hotel · Demo · Deluxe River 101`)**:
   - Booking: `7c75f93a-cbf5-468e-b9db-da8f5c279dcc`.
   - Tiền phòng: `3.000.000 ₫` − mã đối tác `RIVER15` (15%): `450.000 ₫` = **`2.550.000 ₫`**.
   - Chuyển sang **`CONFIRMED`** (`Đặt phòng thành công!`) ngay sau sự kiện `payment_in` từ SePay sandbox và hiển thị khớp trên sổ cái Admin **Đơn đặt & Thanh toán**.

## Bằng chứng giao diện (`1440×900` toàn cửa sổ, không cắt cúp)

| Ba nguồn trả giá trực tiếp | Agoda gián đoạn & nút `"Thử lại"` | Checkout áp mã `RIVER15` & SePay Sandbox (`:49518`) |
|---|---|---|
| ![StayFinder, Booking.com và Agoda cùng trả báo giá](price-comparison-ready.png) | ![Agoda tạm dừng trên cổng 8092, hiển thị nút Thử lại trong khi StayFinder và Booking.com vẫn sẵn sàng](price-comparison-agoda-pending.png) | ![Checkout áp mã RIVER15 giảm 450.000 đồng còn 2.550.000 đồng kèm khung mô phỏng SePay Sandbox](checkout-promotion.png) |

| Vai trò | Luồng giao diện đã xác minh trên Chromium `1440×900` |
|---|---|
| Customer | Đăng nhập `customer.demo@stayfinder.local`, xem `"Gợi ý dành cho bạn"` cá nhân hóa tại Trang chủ, sắp xếp `"Giá thấp → cao"` tại Tìm kiếm, mở bảng so sánh giá 3 nguồn (`StayFinder`, `Booking.com`, `Agoda`), kiểm chứng trạng thái lỗi Agoda và bấm `"Thử lại"` phục hồi trực tiếp sau khi mở lại `:8092`, áp mã `RIVER15` tại Checkout, xác nhận thanh toán qua SePay sandbox và gửi đánh giá 5 sao cho đơn hoàn tất `de000000-0000-4000-8000-000000000503` |
| Partner | Đăng nhập `partner.demo@stayfinder.local`, mở mục **Đánh giá từ khách**, phản hồi đánh giá 5 sao tại `River Hotel · Demo` và kiểm chứng trạng thái `Đã phản hồi` (`1/1`, điểm trung bình `5.0 / 5.0`) |
| Admin | Đăng nhập `admin.demo@stayfinder.local`, mở tab **Đơn đặt & Thanh toán**, lọc đơn `Đã xác nhận` và đối chiếu đơn `7c75f93a-cbf5-468e-b9db-da8f5c279dcc` (`2.550.000 ₫`, giảm `−450.000 ₫ (RIVER15)`) cùng sổ cái thanh toán |

## Giới hạn phạm vi

- Không sử dụng tài khoản ngân hàng thật hoặc giao dịch tiền thật; tài khoản nhận trên ảnh chụp màn hình là tài khoản thử nghiệm sandbox đã được che chữ số (`••••••0002 (Demo Sandbox)`).
- Đợt kiểm chứng giao diện này thực hiện trên trình duyệt Chromium `1440×900`; thiết bị di động vật lý Android/iOS không nằm trong phạm vi chạy tự động này.
