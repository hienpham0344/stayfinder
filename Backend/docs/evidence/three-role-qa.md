# Kiểm thử ba vai trò: Customer, Partner và Admin

## Chạy lại trên máy

Từ thư mục gốc, chạy `bash dev.sh` (hoặc `bash dev.sh --offline-sepay --no-open`, hỗ trợ thêm `--lan` cho thiết bị di động cùng mạng Wi-Fi). Trình khởi chạy bật đầy đủ **6 tiến trình cục bộ**:

1. `PostgreSQL 16` (`127.0.0.1:49516`, database `stayfinder_demo`, tự động chạy đủ **12 migration `000..011`** và dữ liệu mẫu `scripts/dev-seed.sql`).
2. `Booking.com Mock Server` (`127.0.0.1:8091`, báo giá định thức SHA-256 ở chế độ `dataMode = "SANDBOX"`).
3. `Agoda Mock Server` (`127.0.0.1:8092`, báo giá định thức SHA-256 ở chế độ `dataMode = "SANDBOX"`).
4. `StayFinder Backend API` (`127.0.0.1:49517`, kết nối trực tiếp hai nguồn OTA mock và SePay sandbox / trình mô phỏng chữ ký HMAC cục bộ).
5. `SePay Sandbox SSE Relay / Trình mô phỏng thanh toán cục bộ` (`127.0.0.1:49518`, hỗ trợ Exact Pay, `UNDERPAID`, `OVERPAID`, memo-only `SF...` và `UNMATCHED`).
6. `Expo Web` (`127.0.0.1:49519`).

Dữ liệu mẫu `scripts/dev-seed.sql` tạo sẵn ba tài khoản demo (`customer.demo@stayfinder.local`, `partner.demo@stayfinder.local`, `admin.demo@stayfinder.local`), hai chỗ nghỉ đã duyệt (`River Hotel · Demo`, `Azure Villa · Demo`), mã ưu đãi đối tác `RIVER15` (giảm 15% cho đơn từ 500.000 ₫), `2.000` điểm thưởng tích lũy (`COMPLETED`) trong `reward_ledger` của `customer.demo@stayfinder.local`, và đơn `COMPLETED` `de000000-0000-4000-8000-000000000503` để kiểm chứng ngay luồng đánh giá và phản hồi.

Khi dịch vụ đã sẵn sàng, chạy kịch bản kiểm thử HTTP ba vai trò:

```bash
python3 scripts/test-three-roles.py
```

Kịch bản tạo tài khoản QA độc lập (`customer`, `customer2`, `admin`, `partnerA`, `partnerB`) trong `stayfinder_demo`, không xóa dữ liệu demo có sẵn, lưu khóa phiên cục bộ tại `.local/stayfinder/qa-roles.json` (`0600`, gitignored) và ghi báo cáo đã loại thông tin nhạy cảm tại `.local/stayfinder/qa-three-roles-report.json`.

## Chức năng đã nối và kiểm chứng

- **Khám phá, gợi ý & tìm kiếm**: Trang chủ hiển thị mục `"Gợi ý dành cho bạn"` từ `/api/recommendations` (cá nhân hóa theo lịch sử lưu trú, loại trừ chỗ nghỉ đã đặt/đã yêu thích); màn Tìm kiếm hỗ trợ lọc và sắp xếp giá trực tiếp.
- **So sánh giá phòng trực tiếp (`/price-comparison`)**: Backend gọi song song `Booking.com` và `Agoda`, kiểm chứng toán học từng báo giá (`pricePerNight * nights + taxesAndFees == totalPrice`), gắn nhãn `dataMode = "SANDBOX"` trung thực trên mock cục bộ và chỉ trao huy hiệu `"Giá tốt nhất"` (`bestValue = true`) theo đúng giá trị số thấp nhất; đồng thời cô lập lỗi từng phần với nút `"Thử lại"` phục hồi trực tiếp.
- **Khuyến mãi (giới hạn mỗi khách), điểm thưởng & khóa giá Checkout**: Mã Partner giảm theo phần trăm trước (làm tròn xuống đến đồng), sau đó trừ voucher đổi điểm; cả hai điều kiện đơn tối thiểu tính trên tiền phòng gốc. Hệ thống giới hạn số lần dùng mỗi mã ưu đãi trên từng khách (`max-per-user = 1`), khóa giá bằng `expectedTotalPrice` và hiển thị mã VietQR SVG ISO/IEC 18004 ngoại tuyến kèm ảnh QR SePay.
- **Sổ cái thanh toán, trích xuất mã `SF...` từ nội dung & xử lý bất thường**: Mọi sự kiện `payment_in` có chữ ký HMAC hợp lệ từ SePay được ghi nhận nguyên tử vào sổ cái và trả HTTP `200`; hỗ trợ trích xuất mã `SF...` từ `content` khi ngân hàng bỏ trống trường `code`. Giao dịch thiếu tiền (`UNDERPAID`) giữ đơn chưa xác nhận; giao dịch dư tiền (`OVERPAID`) **xác nhận đơn phòng** và mở hồ sơ hoàn phần dư; chuyển khoản muộn (`LATE_PAYMENT`), trùng (`DUPLICATE_PAYMENT`) hoặc không khớp mã (`UNMATCHED`) đều được lưu vào `payment_anomalies` mà không cộng trùng doanh thu.
- **Hủy đơn `CONFIRMED` trước ngày nhận phòng & hoàn tiền qua Admin**: Khách có thể hủy đơn đã thanh toán `CONFIRMED` khi `today < checkIn`, giải phóng hạn mức mã ưu đãi/voucher và tự động mở hồ sơ `BOOKING_CANCELLED_REFUND`. Admin duyệt tạo lệnh hoàn tiền (`/api/admin/payment-anomalies/{id}/refunds`) và xác nhận hoàn tất chuyển khoản hoàn (`/api/admin/payment-refunds/{id}/complete`), chuyển trạng thái thanh toán sang `REFUNDED` và hoàn trả đúng doanh thu ròng.
- **Đánh giá, phản hồi & sổ cái quản trị**: Customer gửi đánh giá trên đơn `COMPLETED`, Partner phản hồi tại `/partner/reviews`, Admin kiểm duyệt review, quản lý tài khoản (thu hồi phiên JWT tức thời qua `auth_version`) và đối soát toàn hệ thống.

## Kết quả kiểm chứng trên `base commit 0d7f536` (`workingTreeDirty: true`)

| Hạng mục kiểm tra | Lệnh thực thi | Kết quả |
|---|---|---|
| MockServers (`agoda` + `booking`) | `bash MockServers/mvnw -f MockServers/pom.xml -B test` | **22/22 PASS** (`0` fail, `0` skip) |
| Regression migration (`000..011`, `12` SQL migrations) | `python3 Backend/scripts/test-migrations.py --output Backend/docs/evidence/migrations.json` | **11/11 PASS** (`5.816 s`) |
| Backend unit + PostgreSQL 16 integration & race suite | `VERIFY_MIGRATIONS=true bash Backend/scripts/test-database.sh -B` (`-Dstayfinder.integration=true`) | **333/333 PASS** trên **61** suite (`0` fail, `0` error, `0` skip) |
| Frontend TypeScript, unit/contract tests & Web export | `cd Frontend && npm run typecheck && npm test && npx expo export --platform web --output-dir /tmp/sf-wave2-web-export` | **83/83 PASS** (`0` lỗi type, xuất sạch **39** route tĩnh) |
| Kiểm thử đơn vị cổng thanh toán & trình khởi chạy dev | `python3 -m unittest -v scripts/test-dev-payment.py` | **20/20 PASS** (`16.40 s`) |
| Đồng bộ hợp đồng OpenAPI | `python3 Backend/scripts/generate-openapi.py --check` | **PASS** (`OpenAPI spec is in sync`) |
| Luồng HTTP 3 vai trò + OTA + giới hạn mã + hủy hoàn tiền `CONFIRMED` | `python3 scripts/test-three-roles.py` | **15/15 kịch bản PASS** |
| Ma trận sổ cái SePay (hợp lệ, lặp, thiếu tiền, dư tiền, memo-only, đơn hủy, hết hạn, không mã, hủy hoàn tiền) | Chạy thực tế qua chữ ký HMAC `timestamp.rawBody` → `/api/payments/webhook/sepay` | **9/9 nhóm PASS** (HTTP `200` intake, ghi nhận đúng anomaly & hoàn tiền `REFUNDED`) |

### Đối chiếu giao dịch thanh toán & hoàn tiền thực tế (`runId: 992785790e15`)

1. **Đơn chồng ưu đãi của `customer` (`CONFIRMED`)**:
   - Booking: `b8c810d4-d09b-44bb-bcff-348b9c0bbcc6` · Payment: `b43626b1-6443-4a0c-865b-e2a0896ecab2`.
   - Tiền phòng: `1.000.000 ₫` − giảm Partner (20%): `200.000 ₫` − voucher đổi điểm: `100.000 ₫` = **`700.000 ₫`**.
   - Khi `customer` thử đặt lần 2 với cùng mã `QA20` (`usageLimit = 2`, `max-per-user = 1`), hệ thống chặn đúng **`HTTP 409`**.
2. **Đơn thanh toán rồi hủy trước ngày nhận phòng của `customer2` (`CONFIRMED` → `CANCELLED` → `BOOKING_CANCELLED_REFUND` → `REFUNDED`)**:
   - Booking: `b5eae135-ba57-4ed3-9930-ed8044a2e077` · Payment: `f88a0ccc-9f5a-41a7-aa9c-240547abe57c` (`800.000 ₫`).
   - Anomaly: `d594e4c1-12f5-4f6c-9f95-4697da0a04c7` (`BOOKING_CANCELLED_REFUND`, `refundDueAmount = 800.000 ₫`) → Refund: `ddaf51c9-66ac-434d-a4e2-c407087bceda` (`SUCCEEDED`) → `/api/admin/payments?status=REFUNDED` ghi nhận `REFUNDED` và hoàn trả doanh thu Partner đúng `800.000 ₫`.
3. **Đơn mẫu `RIVER15` (3 đêm tại `River Hotel · Demo · Deluxe River 101`)**:
   - Booking: `fe4fe0f6-47eb-47cd-8ff2-d669519f1c23` · Payment: `0ff7b66c-2a06-4e85-916a-2bb2c11bc98e`.
   - Tiền phòng: `3.000.000 ₫` − mã đối tác `RIVER15` (15%): `450.000 ₫` = **`2.550.000 ₫`** → **`CONFIRMED`**.

## Bằng chứng giao diện (`1440×900` toàn cửa sổ, không cắt cúp)

| Ba nguồn trả giá trực tiếp | Agoda gián đoạn & nút `"Thử lại"` | Checkout áp mã `RIVER15` & SePay Simulator (`:49518`) |
|---|---|---|
| ![StayFinder, Booking.com và Agoda cùng trả báo giá](price-comparison-ready.png) | ![Agoda tạm dừng trên cổng 8092, hiển thị nút Thử lại trong khi StayFinder và Booking.com vẫn sẵn sàng](price-comparison-agoda-pending.png) | ![Checkout áp mã RIVER15 giảm 450.000 đồng còn 2.550.000 đồng kèm khung mô phỏng SePay Sandbox](checkout-promotion.png) |

## Giới hạn phạm vi

- Không sử dụng tài khoản ngân hàng thật hoặc giao dịch tiền thật; tài khoản nhận là tài khoản mô phỏng/sandbox (`STAYFINDER001` / `••••••0002`).
- Thiết bị di động vật lý Android/iOS không nằm trong phạm vi chạy tự động trên máy chủ kiểm thử này (hỗ trợ kết nối thủ công qua `bash dev.sh --lan`).
