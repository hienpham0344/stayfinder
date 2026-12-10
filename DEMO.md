# Kịch bản bảo vệ StayFinder

## Chạy bằng một lệnh trên máy hiện tại

Từ thư mục gốc, chạy `bash dev.sh`. Lệnh tự động khởi động **6 tiến trình cục bộ** với luồng so sánh giá trực tiếp qua Backend (`STAYFINDER`, `Booking.com`, `Agoda`) và thanh toán SePay sandbox:

| Tiến trình | Cổng / Địa chỉ | Chức năng |
| --- | --- | --- |
| `PostgreSQL` | `127.0.0.1:49516` | Cơ sở dữ liệu `stayfinder_demo` riêng trong `.local/stayfinder`, tự chạy migration và nạp `scripts/dev-seed.sql` |
| `StayFinder API` | `http://127.0.0.1:49517` | Spring Boot REST API tổng hợp giá (`STAYFINDER`, `Booking.com`, `Agoda`), giữ phòng, khuyến mãi và đối soát SePay |
| `Booking.com Mock` | `http://127.0.0.1:8091` | Dịch vụ báo giá OTA mô phỏng Booking.com (`MockServers/booking`) |
| `Agoda Mock` | `http://127.0.0.1:8092` | Dịch vụ báo giá OTA mô phỏng Agoda (`MockServers/agoda`) |
| `SePay Sandbox Simulator + Relay` | `http://127.0.0.1:49518` | Trang mô phỏng thanh toán SePay kết hợp tiến trình CLI relay chuyển tiếp webhook có chữ ký về API `:49517` |
| `Expo Web` | `http://127.0.0.1:49519` | Ứng dụng web cho cả 3 vai trò (`CUSTOMER`, `PARTNER`, `ADMIN`), kết nối trực tiếp `http://127.0.0.1:49517` |

Lần đầu chạy, đăng nhập SePay theo mã thiết bị mà CLI hiển thị và cấp quyền (tài khoản SePay cần bật **Test Mode**). Lệnh tự cấu hình tài khoản ngân hàng thử, webhook có chữ ký và relay; dữ liệu cùng phiên CLI nằm trong `.local/stayfinder` và được giữ lại cho các lần chạy sau. Kết nối SePay sandbox cần Internet. [Chi tiết luồng sandbox](Backend/docs/OPERATIONS.md#verified-sepay-sandbox-delivery)

### Tài khoản & dữ liệu demo có sẵn (`scripts/dev-seed.sql`)

Khi chạy `bash dev.sh`, hệ thống nạp sẵn 3 tài khoản theo đúng 3 vai trò cùng 2 chỗ nghỉ đang hoạt động (**River Hotel · Demo** tại Hoàn Kiếm, Hà Nội và **Azure Villa · Demo** tại Sơn Trà, Đà Nẵng — tổng cộng 6 phòng) để giảng viên/hội đồng UIT chấm ngay mà không cần chạy SQL thủ công:

| Vai trò | Email đăng nhập | Mật khẩu | Dữ liệu & luồng chấm điểm có sẵn |
| --- | --- | --- | --- |
| `CUSTOMER` | `customer.demo@stayfinder.local` | `StayFinder@2026` | Có sẵn 1 đơn `COMPLETED` (đã thanh toán `2,000,000 VND`) tại **River Hotel · Demo** để chấm ngay luồng **Đánh giá/Review** mà không cần chờ qua `12:00` trưa ngày trả phòng; thử gợi ý trang chủ, sắp xếp tìm kiếm, so sánh giá và đặt phòng mới. |
| `PARTNER` | `partner.demo@stayfinder.local` | `StayFinder@2026` | Quản lý **River Hotel · Demo** & **Azure Villa · Demo**, có sẵn mã khuyến mãi **`RIVER15`** giảm `15%` cho đơn từ `500,000 VND` (tối đa 100 lượt, hạn 365 ngày) tại **River Hotel · Demo**, theo dõi đơn đặt và **phản hồi review** tại mục **Đánh giá từ khách**. |
| `ADMIN` | `admin.demo@stayfinder.local` | `StayFinder@2026` | Duyệt hồ sơ đối tác và chỗ nghỉ chờ duyệt, kiểm duyệt review tại **Hàng đợi kiểm duyệt**, quản lý tài khoản, xem thống kê **Tổng quan** và tra cứu sổ cái giao dịch tại tab **Đơn đặt & Thanh toán** (`/admin/bookings`). |

### Trình tự chấm nhanh trên `bash dev.sh`

1. Mở [Expo Web](http://127.0.0.1:49519) và đăng nhập `customer.demo@stayfinder.local` / `StayFinder@2026`. Tại **Trang chủ**, kiểm tra mục **"Gợi ý dành cho bạn"**; sang **Tìm kiếm**, thử thanh sắp xếp trực tiếp (**Mới nhất**, **Giá thấp → cao**, **Giá cao → thấp**, **Tên A → Z**) và mở **River Hotel · Demo** hoặc **Azure Villa · Demo**.
2. Chọn ngày ở tương lai (1 phòng) và bấm **So sánh giá**. Backend truy vấn song song `Booking.com Mock (:8091)` và `Agoda Mock (:8092)` để đối chiếu trực tiếp với giá **`STAYFINDER`** (hiển thị trạng thái từng nguồn và nút **"Thử lại"** nếu máy chủ báo giá phản hồi chậm hoặc lỗi mạng).
3. Bấm **Tiếp tục đặt với StayFinder**, áp mã khuyến mãi **`RIVER15`** (với đơn tại **River Hotel · Demo** từ `500,000 VND`), giữ phòng và tạo mã thanh toán SePay. Ngay trên màn hình Checkout, bấm nút tắt **"Mở trang mô phỏng SePay Sandbox (:49518)"** (hoặc mở [trang thanh toán sandbox](http://127.0.0.1:49518)), chọn đúng mã đơn và gửi giao dịch thử. Trở lại app để xem đơn tự chuyển sang `CONFIRMED`.
4. Vào danh sách đặt phòng của `customer.demo@stayfinder.local`, mở đơn `COMPLETED` tại **River Hotel · Demo** để gửi đánh giá sao và nhận xét. Đăng nhập `partner.demo@stayfinder.local` để phản hồi review, quản lý mã `RIVER15` và kiểm tra đơn mới; sau đó đăng nhập `admin.demo@stayfinder.local` để kiểm duyệt nội dung và đối chiếu đơn/thanh toán tại tab **"Đơn đặt & Thanh toán"**.

Nhấn `Ctrl+C` ở terminal để dừng toàn bộ 6 tiến trình. Dùng `bash dev.sh --check` để kiểm tra công cụ (`Java 21`, `PostgreSQL`, `Node`, `Maven`, `Expo`, `SePay CLI`) hoặc `bash dev.sh --no-open` để khởi động mà không tự mở trình duyệt. Nếu phòng đã được giữ/đặt cho khoảng ngày đang chọn, hãy chọn phòng khác hoặc đổi ngày.

## 1. Chuẩn bị môi trường demo

> **Lưu ý:** Mục 1 và Mục 2 hướng dẫn **khởi tạo thủ công từ cơ sở dữ liệu trống (`stayfinder_demo`)** bằng `Backend/scripts/setup-demo-database.sh` khi không dùng bộ tài khoản/chỗ nghỉ dựng sẵn của `bash dev.sh`.

Cần Node.js 22 LTS (22.13+), Java 21, PostgreSQL 16+, `psql` và `openssl`. Chạy các lệnh sau tại thư mục gốc với một cơ sở dữ liệu cục bộ, trống mang tên `stayfinder_demo`. Nếu chưa có PostgreSQL cục bộ, có thể khởi chạy nhanh bằng Docker:

```bash
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
docker run --name stayfinder-demo-db --detach \
  -p 127.0.0.1:55438:5432 \
  -e POSTGRES_USER=stayfinder_demo -e POSTGRES_DB=stayfinder_demo \
  -e POSTGRES_PASSWORD postgres:16
docker exec stayfinder-demo-db pg_isready -U stayfinder_demo -d stayfinder_demo
```

Khi PostgreSQL đã sẵn sàng, chạy migration và seed danh mục loại hình chỗ nghỉ, loại phòng, tiện nghi cơ bản (script từ chối host ngoài loopback và database đã có bảng dữ liệu):

```bash
export PGHOST=127.0.0.1 PGPORT=55438 PGUSER=stayfinder_demo
export PGPASSWORD="$POSTGRES_PASSWORD"  # Với PostgreSQL có sẵn, dùng mật khẩu cục bộ của bạn.
bash Backend/scripts/setup-demo-database.sh
```

Để sử dụng luồng **So sánh giá trực tiếp** qua Backend, mở hai terminal riêng để chạy hai dịch vụ `MockServers` (`Booking.com :8091` và `Agoda :8092`). Trên Windows PowerShell, thay `./mvnw` bằng `.\mvnw.cmd`:

```bash
(cd MockServers && ./mvnw -pl booking spring-boot:run)
```

```bash
(cd MockServers && ./mvnw -pl agoda spring-boot:run)
```

Chạy Backend ở terminal đã nạp biến môi trường database. Backend mặc định trỏ `BOOKING_API_BASE_URL=http://localhost:8091` và `AGODA_API_BASE_URL=http://localhost:8092`. Khi trình diễn thanh toán SePay thủ công, nạp thêm `SEPAY_BANK_ACCOUNT_NUMBER` và `SEPAY_WEBHOOK_SECRET` từ cấu hình sandbox riêng trước khi khởi động theo [hướng dẫn relay sandbox](Backend/docs/OPERATIONS.md#verified-sepay-sandbox-delivery):

```bash
export SPRING_DATASOURCE_URL="jdbc:postgresql://127.0.0.1:$PGPORT/stayfinder_demo"
export SPRING_DATASOURCE_USERNAME="$PGUSER" SPRING_DATASOURCE_PASSWORD="$PGPASSWORD"
export JWT_SECRET_BASE64="$(openssl rand -base64 32)"
export CORS_ALLOWED_ORIGINS=http://localhost:8081,http://localhost:8082
(cd Backend && ./mvnw spring-boot:run)
```

Ở terminal khác, kiểm tra health rồi chạy Frontend. Đặt `EXPO_PUBLIC_PRICE_API_BASE_URL=http://127.0.0.1:8080` để gọi API tổng hợp giá thật trên Backend (kết nối `MockServers` `:8091` và `:8092`), hoặc đổi thành `EXPO_PUBLIC_PRICE_API_BASE_URL=mock` nếu muốn mô phỏng ngoại tuyến ngay trên trình duyệt (chuyển nhanh giữa **Cả hai có giá** và **Agoda chưa trả giá** khi không bật `MockServers`). Với thiết bị Android thật, dùng địa chỉ LAN của máy; với trình giả lập Android, dùng `http://10.0.2.2:8080`:

```bash
curl --fail http://127.0.0.1:8080/actuator/health
(cd Frontend && npm ci && \
  EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8080 \
  EXPO_PUBLIC_PRICE_API_BASE_URL=http://127.0.0.1:8080 \
  npm run web -- --host localhost --port 8081)
```

Mở `http://localhost:8081`, chọn phòng còn trống và ngày ở rồi bấm **So sánh giá** để kiểm tra bảng đối chiếu `STAYFINDER` với `Booking.com` và `Agoda` (kèm nút **"Thử lại"** khi thử tắt một mock server). Chọn **Tiếp tục đặt với StayFinder** để giữ phòng và tạo mã SePay theo giá VND do Spring tính.

## 2. Chuẩn bị ba vai trò và dữ liệu

> **Chỉ áp dụng khi khởi tạo database trống thủ công (`setup-demo-database.sh`):** Đoạn lệnh SQL nâng quyền `admin` dưới đây dùng cho database vừa tạo ở Mục 1 khi chưa có tài khoản quản trị nào (`NOT EXISTS (SELECT FROM public.users WHERE role = 'admin')`). Nếu chạy bằng `bash dev.sh`, `scripts/dev-seed.sql` đã tạo sẵn đủ 3 tài khoản `admin.demo@stayfinder.local`, `partner.demo@stayfinder.local` và `customer.demo@stayfinder.local` nên không cần bước này.

1. Đăng ký ba tài khoản demo bằng giao diện. Dùng địa chỉ email riêng cho Admin, người sẽ nộp hồ sơ Partner, và khách đặt phòng.
2. Khởi tạo Admin một lần bằng quyền quản trị database demo. Trong terminal có `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` của `stayfinder_demo`, nhập chính xác email Admin vừa đăng ký. Lệnh chỉ cập nhật tài khoản khớp email khi database là `stayfinder_demo` và chưa tồn tại Admin nào. Sau khi nhận `UPDATE 1`, đăng nhập lại.
3. Từ hồ sơ của tài khoản ứng viên, nhập tên doanh nghiệp và mô tả rồi gửi hồ sơ đối tác. Đăng nhập Admin, mở **Hàng đợi kiểm duyệt**, duyệt hồ sơ và đăng nhập lại bằng tài khoản Partner để nhận phiên với quyền mới.
4. Partner tạo chỗ nghỉ, thêm phòng `AVAILABLE` (giá nguyên VND, sức chứa ít nhất 2 khách) và cấu hình **Mã khuyến mãi** nếu cần. Admin duyệt chỗ nghỉ sau lần chỉnh sửa phòng cuối cùng. Khách tìm theo tên chỗ nghỉ và chọn ngày ở tương lai.

```bash
read -r -p 'Email Admin đã đăng ký trong database demo: ' demo_admin_email
psql -X -h 127.0.0.1 -p "${PGPORT:-55438}" -U "${PGUSER:-stayfinder_demo}" \
  -d stayfinder_demo -v ON_ERROR_STOP=1 -v demo_admin_email="$demo_admin_email" <<'SQL'
UPDATE public.users
SET role = 'admin', auth_version = auth_version + 1, version = version + 1
WHERE current_database() = 'stayfinder_demo'
  AND email = lower(trim(:'demo_admin_email'))
  AND role = 'customer' AND enabled
  AND NOT EXISTS (SELECT FROM public.users WHERE role = 'admin');
SQL
```

Hợp đồng payload và mã phản hồi nằm trong [OpenAPI](Backend/docs/openapi.yaml). Dùng phiên trình duyệt riêng cho từng vai trò để chuyển cảnh mượt khi bảo vệ.

## 3. Kịch bản trình diễn và bằng chứng

| Kịch bản | Điều cần quan sát |
| --- | --- |
| Phân quyền & 3 workspace | Đăng ký mới tạo `CUSTOMER`. Admin duyệt hồ sơ đối tác, Partner đăng nhập lại và chỉ quản lý đúng chỗ nghỉ thuộc tài khoản của mình; Admin xem toàn hệ thống và tab **Đơn đặt & Thanh toán**. |
| Khám phá, sắp xếp & so sánh giá | Trang chủ hiển thị **"Gợi ý dành cho bạn"**; trang Tìm kiếm sắp xếp theo **Mới nhất**, **Giá thấp → cao**, **Giá cao → thấp**, **Tên A → Z**; bảng **So sánh giá** đối chiếu `STAYFINDER` với `Booking.com` (`:8091`) và `Agoda` (`:8092`) và cho phép bấm **"Thử lại"** khi gặp lỗi/timeout. |
| Khuyến mãi & thanh toán SePay | Khách áp mã `RIVER15` (giảm 15% cho đơn từ `500,000 VND` tại `River Hotel · Demo`), tạo booking `PENDING` và mở nhanh SePay Sandbox (`http://127.0.0.1:49518`) ngay từ Checkout để gửi giao dịch đúng số tiền. Booking chuyển `CONFIRMED`, Partner thấy đơn mới và Admin kiểm tra trong **Tổng quan** cùng **Đơn đặt & Thanh toán**. |
| Đánh giá, phản hồi & kiểm duyệt | Với `customer.demo@stayfinder.local`, mở ngay đơn `COMPLETED` có sẵn tại `River Hotel · Demo` để gửi đánh giá mà không phải đợi sau `12:00` trưa ngày trả phòng; Partner phản hồi tại **Đánh giá từ khách** và Admin ẩn/hiện tại **Hàng đợi kiểm duyệt**. |
| Đơn hết hạn | Tạo đơn thứ hai, chờ hết hạn giữ chỗ rồi kiểm tra đơn chuyển `CANCELLED` và Checkout ngừng hiển thị hướng dẫn chuyển khoản. Có thể đặt cấu hình `stayfinder.booking.hold-minutes=1` (`STAYFINDER_BOOKING_HOLD_MINUTES=1`) cho buổi diễn tập riêng để rút ngắn thời gian chờ. |
| Tranh cùng một phòng | Chạy ca `ownershipCapacityAndConcurrentBookingAreEnforcedByPostgres`. Hai yêu cầu đặt trùng khoảng ngày trên cùng phòng vật lý chỉ tạo một booking, yêu cầu còn lại nhận HTTP `409`. |
| Lặp webhook | Chạy ca tích hợp webhook của Backend hoặc phát lại cùng giao dịch sandbox theo runbook. Giao dịch chỉ được ghi nhận một lần, không nhân đôi payment hay điểm thưởng. |

Tách cơ sở dữ liệu kiểm thử `stayfinder_test` khỏi `stayfinder_demo`. Nếu dùng container Docker ở Mục 1, tạo database thứ hai bằng `docker exec stayfinder-demo-db createdb -U stayfinder_demo stayfinder_test` và dùng lại các biến `PG*` để chạy:

```bash
bash Backend/scripts/test-database.sh
```

Giữ báo cáo Maven và ảnh chụp trạng thái booking đã che thông tin tài khoản thật, token và bí mật cấu hình; lưu bằng chứng theo đúng commit bảo vệ. Chế độ USD chạy khi để trống `EXPO_PUBLIC_API_BASE_URL` và chỉ mô phỏng dữ liệu trên trình duyệt. Trong chế độ VND kết nối Backend, giá OTA đến từ `MockServers` cục bộ (`:8091`, `:8092`) qua bộ tổng hợp của Spring Boot (hoặc mô phỏng tại client khi đặt `EXPO_PUBLIC_PRICE_API_BASE_URL=mock`), còn thanh toán thực hiện qua SePay sandbox.

## 4. Sơ đồ dùng khi bảo vệ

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
    BOOKINGS ||--o{ REVIEWS : supports
```

```mermaid
sequenceDiagram
    actor Customer as Khách
    participant App as Expo
    participant API as StayFinder API
    participant DB as PostgreSQL
    participant SP as SePay sandbox
    Customer->>App: Chọn phòng và ngày ở
    App->>API: Tạo booking
    API->>DB: Khóa phòng, kiểm tra trùng và lưu giá snapshot
    API-->>App: Booking PENDING, tổng tiền và hạn giữ
    App->>API: Tạo payment
    API-->>App: Trạng thái PENDING và hướng dẫn chuyển khoản
    SP->>API: Gửi webhook có chữ ký
    alt Đúng thông tin và booking còn hiệu lực
        API->>DB: Lưu giao dịch một lần, xác nhận booking
        App->>API: Đọc trạng thái
        API-->>App: CONFIRMED
    else Đơn đã hết hạn hoặc giao dịch không khớp
        API->>DB: Ghi nhận giao dịch cần đối soát
        App->>API: Đọc trạng thái
        API-->>App: Trạng thái booking hiện tại
    end
```
