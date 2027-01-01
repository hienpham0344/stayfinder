# Kịch bản bảo vệ khóa luận StayFinder

## Chạy trọn bộ bằng một lệnh (Khuyên dùng khi bảo vệ)

Từ một bản clone mới, tại thư mục gốc chạy trực tiếp (`./dev.sh` đã có quyền thực thi `100755`):

```bash
./dev.sh
# hoặc chế độ phòng bảo vệ ngoại tuyến (không cần Internet / SePay Cloud CLI):
bash dev.sh --offline-sepay
# hoặc chế độ mở mạng LAN để điện thoại thật cùng Wi-Fi quét QR & truy cập app:
bash dev.sh --lan
```

Launcher tự động xử lý trọn gói trên máy mới:
- Tự chạy `npm ci` (fallback `npm install`) nếu `Frontend/node_modules/.bin/expo` chưa tồn tại.
- Biên dịch `MockServers` và `Backend` trực tuyến qua Maven Wrapper theo mặc định (chỉ dùng `mvn -o` khi truyền `--offline`).
- Khởi tạo cụm PostgreSQL 16 riêng trong `.local/stayfinder`, chạy đủ **12 bản migration (`000`–`011`)** và nạp idempotent `scripts/dev-seed.sql`.
- Tự kết nối SePay Cloud Sandbox CLI nếu máy đã đăng nhập Test Mode; **nếu máy không cài `sepay` CLI, mất Internet tại phòng bảo vệ hoặc relay lỗi, hệ thống tự động chuyển sang Trình mô phỏng SePay cục bộ có chữ ký HMAC (`STAYFINDER001` / `MB`)** mà không chặn quá trình khởi động.

Hệ thống khởi chạy **6 tiến trình cục bộ** và tự mở [http://127.0.0.1:49519](http://127.0.0.1:49519):

| Tiến trình | Cổng / Địa chỉ | Chức năng |
| --- | --- | --- |
| `PostgreSQL 16` | `127.0.0.1:49516` | Cơ sở dữ liệu `stayfinder_demo` trong `.local/stayfinder`, đã áp dụng `000`–`011` và `scripts/dev-seed.sql` |
| `StayFinder API` | `http://127.0.0.1:49517` | Spring Boot REST API tổng hợp giá OTA, khóa giá checkout, giữ phòng, khuyến mãi, VietQR và đối soát SePay |
| `Booking.com Mock` | `http://127.0.0.1:8091` | Tiến trình phụ trợ (`auxiliary`) mô phỏng báo giá OTA Booking.com (biến thiên tất định SHA-256) |
| `Agoda Mock` | `http://127.0.0.1:8092` | Tiến trình phụ trợ (`auxiliary`) mô phỏng báo giá OTA Agoda (biến thiên tất định SHA-256) |
| `SePay Simulator / Relay` | `http://127.0.0.1:49518` | Trang mô phỏng chuyển khoản SePay ký HMAC-SHA256 chuẩn (hoặc CLI relay chuyển tiếp webhook về `:49517`) |
| `Expo Web` | `http://127.0.0.1:49519` | Ứng dụng cho cả 3 vai trò (`CUSTOMER`, `PARTNER`, `ADMIN`), lưu phiên bền vững qua `localStorage` / `expo-secure-store` |

> **Demo khả năng chịu lỗi (Degraded Mode) trực tiếp trên `bash dev.sh`:** `booking-mock-server` (`:8091`), `agoda-mock-server` (`:8092`) và `sepay-relay` được giám sát ở chế độ **phụ trợ không gây sập (`auxiliary`)**. Khi dừng thử tiến trình `agoda-mock-server` hoặc `booking-mock-server` ngay lúc `bash dev.sh` đang chạy, launcher chỉ ghi một dòng cảnh báo trên terminal và **giữ nguyên PostgreSQL, StayFinder API, SePay Simulator cùng Expo Web hoạt động bình thường** để hội đồng bấm **So sánh giá**, quan sát trạng thái lỗi từng nhà cung cấp và kiểm tra nút **"Thử lại"** trực tiếp.

### Tài khoản & dữ liệu demo có sẵn (`scripts/dev-seed.sql`)

`scripts/dev-seed.sql` nạp sẵn 3 tài khoản theo 3 vai trò cùng 2 chỗ nghỉ đang hoạt động (**River Hotel · Demo** tại Hoàn Kiếm, Hà Nội và **Azure Villa · Demo** tại Sơn Trà, Đà Nẵng — 6 phòng dùng ảnh bìa HTTPS hợp lệ):

| Vai trò | Email đăng nhập | Mật khẩu | Dữ liệu & luồng chấm điểm có sẵn |
| --- | --- | --- | --- |
| `CUSTOMER` | `customer.demo@stayfinder.local` | `StayFinder@2026` | Có sẵn 1 đơn `COMPLETED` (`2.000.000 VND`) tại **River Hotel · Demo** kèm **`2.000` điểm thưởng tích lũy hợp lệ** (có bản ghi `reward_ledger`) để chấm ngay cả hai luồng **Đánh giá sau lưu trú** và **Đổi điểm lấy voucher giảm giá**. |
| `PARTNER` | `partner.demo@stayfinder.local` | `StayFinder@2026` | Quản lý **River Hotel · Demo** & **Azure Villa · Demo** (chỉnh sửa tiện nghi, tọa độ GPS, ảnh HTTPS/loopback, phòng), mã khuyến mãi **`RIVER15`** (giảm `15%` cho đơn từ `500.000 VND`, giới hạn mặc định **`1` lượt/khách hàng**) và phản hồi review. |
| `ADMIN` | `admin.demo@stayfinder.local` | `StayFinder@2026` | Duyệt hồ sơ đối tác, mở **bảng kiểm tra chi tiết chỗ nghỉ & phòng** (ảnh, địa chỉ, GPS, tiện nghi, danh sách phòng) tại **Hàng đợi kiểm duyệt**, quản lý tài khoản và vận hành **5 tab Tài chính & Đối soát** tại **Đơn đặt & Thanh toán** (`/admin/bookings`). |

### Trình tự chấm nhanh trên `bash dev.sh` (5 phút)

1. **Khám phá, gợi ý & so sánh giá OTA công bằng:** Mở [http://127.0.0.1:49519](http://127.0.0.1:49519), đăng nhập `customer.demo@stayfinder.local` / `StayFinder@2026` (thử bấm `F5` để xác nhận phiên đăng nhập được giữ bền vững). Kiểm tra **"Gợi ý dành cho bạn"** (tự động loại trừ chỗ nghỉ khách đã ở/yêu thích để gợi ý điểm đến mới). Sang **Tìm kiếm**, sắp xếp kết quả, mở phòng và bấm **So sánh giá**: Backend trả `dataMode = "SANDBOX"` (nhãn **"Dữ liệu mô phỏng (Sandbox OTA)"**), nơi `STAYFINDER`, `Booking.com` và `Agoda` có mức giá biến thiên SHA-256 độc lập theo từng phòng/ngày ở và huy hiệu **"Giá tốt nhất"** chỉ gắn cho tổng giá thấp nhất thực tế theo số học.
2. **Khóa giá Checkout, VietQR & giả lập SePay đa kịch bản:** Chọn **Tiếp tục đặt với StayFinder**, kiểm tra thẻ **Thông tin khách đặt phòng**, đổi điểm lấy voucher hoặc áp mã **`RIVER15`**. Hệ thống gửi `expectedTotalPrice` để khóa giá tại thời điểm đặt (nếu giá phòng đổi giữa chừng sẽ trả `409` và tự làm mới báo giá). Màn hình thanh toán hiển thị **mã VietQR SVG chuẩn ISO/IEC 18004 (hoạt động cả khi mất mạng)** + ảnh QR SePay + các nút **Sao chép 1 chạm** (`>= 44dp`) và nút mở **SePay Simulator (`:49518` hoặc IP LAN)**. Tại Simulator, thử thanh toán đúng số tiền (`CONFIRMED`), hoặc tùy chỉnh `amount`, `code`, `content`, `omit_code` để demo chuyển thiếu (`UNDERPAID`), chuyển dư (`OVERPAID`), chỉ ghi mã `SF...` trong nội dung chuyển khoản (`omit_code`), hoặc giao dịch không khớp mã (`UNMATCHED`).
3. **Hủy đơn đã thanh toán trước ngày nhận phòng & hoàn tiền qua Admin:** Với đơn `CONFIRMED` có ngày nhận phòng ở tương lai (`hôm nay < checkIn`), bấm **Hủy đặt phòng & gửi yêu cầu hoàn tiền** trong **Đặt phòng của tôi**. Đơn chuyển sang `CANCELLED`, hoàn trả hạn mức mã khuyến mãi/voucher và tự mở hồ sơ `BOOKING_CANCELLED_REFUND`. Đăng nhập `admin.demo@stayfinder.local`, vào **Đơn đặt & Thanh toán → Đối soát & Bất thường** để tạo lệnh hoàn tiền, sau đó sang tab **Hoàn tiền** xác nhận hoàn tất để giao dịch chuyển sang `REFUNDED`.
4. **Đánh giá, Partner phản hồi & Admin kiểm duyệt:** Quay lại `customer.demo@stayfinder.local` đánh giá đơn `COMPLETED` tại **River Hotel · Demo**; đăng nhập `partner.demo@stayfinder.local` để trả lời review và sửa thông tin chỗ nghỉ (chuyển về `PENDING`); đăng nhập `admin.demo@stayfinder.local` mở trình kiểm tra chi tiết ảnh/GPS/phòng để duyệt lại.

Nhấn `Ctrl+C` để dừng dịch vụ. Dùng `bash dev.sh --check` để kiểm tra công cụ và `bash dev.sh --no-open` nếu không muốn tự mở trình duyệt.

---

## 1. Chuẩn bị môi trường demo thủ công (4 Terminal)

> **Lưu ý nhất quán cổng:** Khi chạy tự động bằng `bash dev.sh`, API lắng nghe tại `:49517`, Simulator tại `:49518` và Web tại `:49519`. Khi chạy thủ công 4 terminal dưới đây, Spring Boot dùng cổng mặc định **`:8080`**, Simulator dùng **`:49518`** và Expo Web dùng **`:8081`**.

Cần Node.js 22 LTS (`22.13+`), Java 21, PostgreSQL 16+, `psql`, Python 3 và `openssl`.

### Bước 1.1 — Khởi tạo PostgreSQL 16, chạy đủ 12 migration (`000`–`011`) và nạp `scripts/dev-seed.sql`

Cách nhanh nhất là dùng `docker-compose.yml` ở thư mục gốc (tự tạo cả hai database `stayfinder_demo` và `stayfinder_test` trên cổng `5432`):

```bash
docker compose up -d
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=stayfinder PGPASSWORD=stayfinder PGDATABASE=stayfinder_demo
python3 Backend/scripts/migrate-database.py
psql -X -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" -v ON_ERROR_STOP=1 -f scripts/dev-seed.sql
```

*(Nếu muốn chạy một container PostgreSQL độc lập trên cổng riêng như `55438`, khởi tạo container `stayfinder_demo`, đặt biến `PG*` tương ứng rồi chạy `python3 Backend/scripts/migrate-database.py` kèm `psql ... -f scripts/dev-seed.sql` như trên trước khi tìm kiếm/đặt phòng.)*

Sau bước này, `stayfinder_demo` đã có đủ **12 migration (`000`–`011`)**, 2 khách sạn mẫu (**River Hotel · Demo**, **Azure Villa · Demo** với 6 phòng và ảnh bìa HTTPS), mã `RIVER15` và 3 tài khoản demo (`customer.demo@stayfinder.local` có sẵn `2.000` điểm thưởng).

### Bước 1.2 — Terminal 1 & 2: Chạy hai máy chủ OTA `MockServers` (`:8091`, `:8092`)

```bash
# Terminal 1 — Booking.com Mock (:8091)
(cd MockServers && ./mvnw -pl booking spring-boot:run)

# Terminal 2 — Agoda Mock (:8092)
(cd MockServers && ./mvnw -pl agoda spring-boot:run)
```

### Bước 1.3 — Terminal 3: Chạy StayFinder Backend (`:8080`) và (tùy chọn) Local SePay Simulator (`:49518`)

```bash
export SPRING_DATASOURCE_URL="jdbc:postgresql://$PGHOST:$PGPORT/stayfinder_demo"
export SPRING_DATASOURCE_USERNAME="$PGUSER" SPRING_DATASOURCE_PASSWORD="$PGPASSWORD"
export JWT_SECRET_BASE64="$(openssl rand -base64 32)"
export SEPAY_WEBHOOK_SECRET="$(openssl rand -hex 32)"
export SEPAY_BANK_ACCOUNT_NUMBER="STAYFINDER001"
export SEPAY_BANK_CODE="MB"
export CORS_ALLOWED_ORIGINS="http://localhost:8081,http://127.0.0.1:8081,http://localhost:8082"
(cd Backend && ./mvnw spring-boot:run)
```

Nếu muốn dùng trang mô phỏng chuyển khoản SePay cục bộ (`http://127.0.0.1:49518`) nối vào Backend `:8080`, chạy thêm trong nền hoặc tab phụ với cùng `SEPAY_WEBHOOK_SECRET`:

```bash
PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-5432}" \
  PGUSER="${PGUSER:-stayfinder}" PGPASSWORD="${PGPASSWORD:-stayfinder}" \
  PGDATABASE=stayfinder_demo \
  DEV_PAYMENT_MODE=local DEV_API_URL=http://127.0.0.1:8080 \
  SEPAY_WEBHOOK_SECRET="$SEPAY_WEBHOOK_SECRET" \
  SEPAY_BANK_ACCOUNT_NUMBER=STAYFINDER001 SEPAY_BANK_CODE=MB \
  python3 scripts/dev-payment.py
```

### Bước 1.4 — Terminal 4: Kiểm tra Health và chạy Expo Frontend (`:8081`)

```bash
curl --fail http://127.0.0.1:8080/actuator/health
(cd Frontend && npm ci && \
  EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8080 \
  EXPO_PUBLIC_PRICE_API_BASE_URL=http://127.0.0.1:8080 \
  EXPO_PUBLIC_SEPAY_SIMULATOR_URL=http://127.0.0.1:49518 \
  npm run web -- --host localhost --port 8081)
```

Mở `http://localhost:8081`, đăng nhập `customer.demo@stayfinder.local` / `StayFinder@2026`, tìm **River Hotel · Demo** hoặc **Azure Villa · Demo**, bấm **So sánh giá**, giữ phòng và thanh toán thử qua `http://127.0.0.1:49518`.

---

## 2. Khởi tạo thủ công 3 vai trò từ database hoàn toàn trống (Tùy chọn)

> **Chỉ áp dụng khi KHÔNG nạp `scripts/dev-seed.sql`:** Nếu bạn khởi tạo một database trống chỉ có danh mục cơ bản bằng `bash Backend/scripts/setup-demo-database.sh` (chạy `000`–`011` và chỉ thêm `accommodation_type`, `room_type`, `features`), chưa có tài khoản hay khách sạn nào, hãy thực hiện quy trình bootstrap 3 vai trò dưới đây:

1. Đăng ký 3 tài khoản riêng trên giao diện cho Admin, ứng viên Partner và Customer.
2. Cấp quyền `admin` cho tài khoản quản trị đầu tiên (chỉ thực thi khi database là `stayfinder_demo` và chưa có `admin` nào), sau đó đăng nhập lại:

```bash
read -r -p 'Email Admin đã đăng ký trong database demo: ' demo_admin_email
psql -X -h "${PGHOST:-127.0.0.1}" -p "${PGPORT:-5432}" -U "${PGUSER:-stayfinder}" \
  -d stayfinder_demo -v ON_ERROR_STOP=1 -v demo_admin_email="$demo_admin_email" <<'SQL'
UPDATE public.users
SET role = 'admin', auth_version = auth_version + 1, version = version + 1
WHERE current_database() = 'stayfinder_demo'
  AND email = lower(trim(:'demo_admin_email'))
  AND role = 'customer' AND enabled
  AND NOT EXISTS (SELECT FROM public.users WHERE role = 'admin');
SQL
```

3. Từ tài khoản ứng viên Partner, gửi hồ sơ đăng ký đối tác → đăng nhập Admin duyệt tại **Hàng đợi kiểm duyệt** → đăng nhập lại tài khoản Partner để mở `/partner`.
4. Partner tạo chỗ nghỉ (ảnh HTTPS, tiện nghi, tọa độ GPS), thêm phòng `AVAILABLE` (giá nguyên VND, sức chứa `>= 2`) và cấu hình **Mã khuyến mãi** → Admin kiểm tra chi tiết chỗ nghỉ/phòng và duyệt sang `ACTIVE` → Customer tìm kiếm, so sánh giá và đặt phòng.

---

## 3. Kịch bản trình diễn và bằng chứng nghiệm thu

| Kịch bản bảo vệ | Điều hội đồng quan sát & cơ chế đảm bảo |
| --- | --- |
| **1. Phân quyền, phiên bền vững & khóa đối tác** | JWT đối chiếu `auth_version` + `enabled` trên từng request; lưu phiên qua `expo-secure-store` (mobile) và `localStorage` (web). Khi Admin khóa tài khoản Partner, toàn bộ chỗ nghỉ của Partner lập tức ẩn khỏi tìm kiếm/chi tiết/đặt phòng và chặn xác nhận giữ chỗ đang chờ. |
| **2. So sánh giá OTA minh bạch (`SANDBOX`) & chịu lỗi** | Bảng **So sánh giá** hiển thị nhãn `"Dữ liệu mô phỏng (Sandbox OTA)"` (`dataMode = "SANDBOX"`). Giá `Booking.com` (`:8091`) và `Agoda` (`:8092`) biến thiên SHA-256 độc lập (`0.86x..1.14x`), có phòng/ngày StayFinder rẻ nhất và có phòng/ngày OTA rẻ hơn; huy hiệu **"Giá tốt nhất"** thuần số học. Tắt thử 1 mock server trên `bash dev.sh` không làm sập stack và nút **"Thử lại"** khôi phục ngay khi bật lại. |
| **3. Khóa giá Checkout (`expectedTotalPrice`) & giới hạn mã KM theo user** | `POST /api/bookings` kiểm tra `expectedTotalPrice`; nếu Partner đổi giá và Admin duyệt ngay lúc khách đang ở màn Checkout, API trả `409 Conflict` và UI tự tải lại báo giá mới. Mã khuyến mãi (như `RIVER15`) giới hạn mặc định **`1` lượt/khách hàng** (`STAYFINDER_PROMOTION_MAX_PER_USER=1`), ngăn 1 tài khoản vét cạn toàn bộ quota. |
| **4. VietQR ngoại tuyến & SePay Simulator đa kịch bản (`:49518`)** | Checkout vẽ trực tiếp mã **VietQR SVG chuẩn ISO/IEC 18004** + QR URL SePay + Sao chép 1 chạm. Tại Simulator (`:49518`), chỉnh `amount`, `code`, `content`, `omit_code`: **(a) Đúng tiền** → `CONFIRMED`; **(b) Thiếu tiền (`UNDERPAID`)** → giữ `PENDING` + mở hồ sơ hoàn tiền; **(c) Dư tiền (`OVERPAID`)** → **vẫn xác nhận `CONFIRMED` cho khách** + mở hồ sơ `OVERPAID` để hoàn phần tiền thừa; **(d) Bỏ trống `code` (`omit_code`) nhưng ghi `SF...` trong `content`** → tự trích xuất mã và xác nhận; **(e) Sai mã (`UNMATCHED`)** → ghi nhận giao dịch chờ đối soát. |
| **5. Hủy đơn `CONFIRMED` trước ngày nhận phòng & hoàn tiền** | Khách hủy đơn đã thanh toán khi `hôm nay < checkIn` (`Asia/Ho_Chi_Minh`) → đơn chuyển `CANCELLED`, nhả mã KM & voucher, xóa outbox điểm thưởng chưa xử lý và mở ca `BOOKING_CANCELLED_REFUND`. Admin xử lý tại **Đối soát & Bất thường → Hoàn tiền**, đẩy trạng thái thanh toán sang `PaymentStatus.REFUNDED`. |
| **6. Đánh giá xác thực, chống lách kiểm duyệt & giới hạn hoãn hoàn tất** | Chỉ chủ đơn `COMPLETED` mới được đánh giá (Partner bị chặn tự đặt/tự đánh giá chỗ nghỉ của mình `403`). Khi Partner đã phản hồi thì không thể sửa nội dung đánh giá (`409`); khi Admin ẩn review vi phạm thì khách không thể xóa rồi đăng lại (`403`). Partner chỉ được hoãn hoàn tất tối đa `+24h` tính từ mốc `12:00` ngày trả phòng gốc. |
| **7. Chống đặt trùng phòng (Concurrency) & lặp Webhook** | Khóa hàng theo thứ tự `accommodation -> room` kết hợp ràng buộc PostgreSQL `EXCLUDE USING gist` đảm bảo 2 request đồng thời trùng ngày trên cùng phòng chỉ 1 đơn thành công, đơn còn lại nhận `409`. Webhook trùng `providerTransactionId` trả `HTTP 200` idempotent, không nhân đôi thanh toán hay điểm thưởng. |

Kiểm thử tự động toàn bộ cơ sở dữ liệu tách biệt trên `stayfinder_test` (script tự chặn mọi `PGHOST` ngoài loopback để bảo vệ dữ liệu):

```bash
bash Backend/scripts/test-database.sh
(cd Frontend && npm run typecheck && npm test)
```

> **Đồng nhất tiền tệ VND (`₫`):** Cả chế độ Offline Demo (khi để trống `EXPO_PUBLIC_API_BASE_URL`, kèm thanh chọn vai trò Demo rõ ràng) lẫn chế độ Live API kết nối Spring Boot đều sử dụng thống nhất tiền tệ **VND (`₫`)**.

---

## 4. Sơ đồ kiến trúc dùng khi bảo vệ

```mermaid
erDiagram
    USERS ||--o{ ACCOMMODATIONS : manages
    USERS ||--o{ BOOKINGS : creates
    USERS ||--o{ PARTNER_APPLICATIONS : submits
    ACCOMMODATIONS ||--o{ ROOM : contains
    ACCOMMODATIONS ||--o{ ACCOMMODATION_SNAPSHOT : snapshots
    ROOM ||--o{ ROOM_SNAPSHOT : snapshots
    BOOKINGS ||--o{ BOOKING_DETAILS : contains
    ACCOMMODATION_SNAPSHOT ||--o{ BOOKING_DETAILS : describes
    ROOM_SNAPSHOT ||--o{ BOOKING_DETAILS : describes
    BOOKINGS ||--o{ PAYMENTS : tracks
    PAYMENTS ||--o{ PAYMENT_ANOMALIES : reconciles
    PAYMENTS ||--o{ PAYMENT_REFUNDS : refunds
    BOOKINGS ||--o{ REVIEWS : supports
```

```mermaid
sequenceDiagram
    actor Customer as Khách hàng
    participant App as Expo App
    participant API as StayFinder API
    participant DB as PostgreSQL 16
    participant SP as SePay / Local Simulator
    actor Admin as Quản trị viên

    Customer->>App: Chọn phòng, áp mã KM/voucher & xác nhận giá
    App->>API: POST /api/bookings (expectedTotalPrice)
    API->>DB: Khóa accommodation -> room, kiểm tra GiST & khớp giá
    API-->>App: Booking PENDING (VND) + hạn giữ chỗ
    App->>API: POST /api/bookings/{id}/payments
    API-->>App: Mã SF..., thông tin TK nhận & VietQR
    SP->>API: POST /api/payments/webhook/sepay (HMAC-SHA256)
    alt Đúng số tiền & giữ chỗ còn hạn
        API->>DB: Ghi payment SUCCESS, xác nhận CONFIRMED
    else Chuyển dư tiền (OVERPAID) & giữ chỗ còn hạn
        API->>DB: Xác nhận CONFIRMED + mở hồ sơ hoàn phần dư (OVERPAID)
    else Chuyển thiếu (UNDERPAID), hết hạn giữ chỗ hoặc không khớp mã
        API->>DB: Giữ chưa xác nhận + mở hồ sơ đối soát / hoàn tiền
    end
    API-->>SP: HTTP 200 {"success": true}
    opt Khách hủy đơn CONFIRMED trước ngày nhận phòng (today < checkIn)
        Customer->>App: Hủy đặt phòng & yêu cầu hoàn tiền
        App->>API: POST /api/bookings/{id}/cancel
        API->>DB: Chuyển CANCELLED, nhả KM/voucher, mở BOOKING_CANCELLED_REFUND
        Admin->>API: Tạo & hoàn tất hoàn tiền (/api/admin/payment-refunds/{id}/complete)
        API->>DB: Cập nhật PaymentStatus.REFUNDED
    end
```
