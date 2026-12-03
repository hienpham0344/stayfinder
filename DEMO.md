# Kịch bản bảo vệ StayFinder

## Chạy bằng một lệnh trên máy hiện tại

Từ thư mục gốc, chạy `bash dev.sh`. Lệnh khởi động PostgreSQL, Spring Boot, Expo web và trang thanh toán SePay sandbox. Lần đầu, đăng nhập SePay theo mã mà CLI hiển thị và cấp quyền. Tài khoản SePay cần bật Test Mode. Lệnh tự cấu hình tài khoản ngân hàng thử, webhook và relay. Dữ liệu cùng phiên CLI nằm trong `.local/stayfinder` và được giữ lại khi chạy lần sau.

1. Mở [app](http://127.0.0.1:49519), đăng ký tài khoản rồi tìm **River Hotel · Demo** hoặc **Azure Villa · Demo**.
2. Chọn ngày tương lai và phòng còn trống. Trong **So sánh giá**, thử **Cả hai có giá** và **Agoda chưa trả giá**.
3. Bấm **Tiếp tục đặt với StayFinder**, giữ phòng rồi tạo mã thanh toán SePay.
4. Mở [trang thanh toán sandbox](http://127.0.0.1:49518), chọn đúng mã đơn và gửi giao dịch thử lên SePay. Trở lại app để xem đơn chuyển sang đã xác nhận.

Giá so sánh là dữ liệu mẫu. Tổng tiền đặt phòng được Spring tính theo phòng và ngày đã chọn. Trang thanh toán gọi CLI SePay chính thức để tạo giao dịch sandbox. CLI relay nhận webhook có chữ ký từ SePay và chuyển tới backend trên máy. Kết nối sandbox cần Internet. [Chi tiết luồng sandbox](Backend/docs/OPERATIONS.md#verified-sepay-sandbox-delivery)

Nhấn Ctrl+C ở terminal để dừng. Dùng `bash dev.sh --check` để kiểm tra công cụ hoặc `bash dev.sh --no-open` để khởi động mà không mở trình duyệt. Nếu phòng đã được đặt cho khoảng ngày đang chọn, chọn phòng khác hoặc đổi ngày.

## 1. Chuẩn bị môi trường demo

Cần Node.js 22 LTS (22.13+), Java 21, PostgreSQL 16+, `psql` và `openssl`. Chạy các lệnh sau tại thư mục gốc. Dùng một cơ sở dữ liệu cục bộ, trống, mang tên `stayfinder_demo`. Nếu đã có PostgreSQL, tạo database này và cấu hình biến kết nối cho `psql`. Có thể dùng Docker cho một PostgreSQL riêng như sau:

```bash
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
docker run --name stayfinder-demo-db --detach \
  -p 127.0.0.1:55438:5432 \
  -e POSTGRES_USER=stayfinder_demo -e POSTGRES_DB=stayfinder_demo \
  -e POSTGRES_PASSWORD postgres:16
docker exec stayfinder-demo-db pg_isready -U stayfinder_demo -d stayfinder_demo
```

Khi PostgreSQL đã sẵn sàng, chạy migration và seed danh mục chỗ nghỉ, loại phòng, tiện nghi. Script từ chối host ngoài loopback và database đã có dữ liệu.

```bash
export PGHOST=127.0.0.1 PGPORT=55438 PGUSER=stayfinder_demo
export PGPASSWORD="$POSTGRES_PASSWORD"  # Với PostgreSQL có sẵn, dùng mật khẩu cục bộ của bạn.
bash Backend/scripts/setup-demo-database.sh
```

Chạy backend trong cùng terminal. Dùng cổng đã cấu hình ở trên và giữ bí mật trong môi trường cục bộ. Khi chạy demo SePay, nạp `SEPAY_BANK_ACCOUNT_NUMBER` và `SEPAY_WEBHOOK_SECRET` từ cấu hình sandbox riêng trước khi khởi động; theo [hướng dẫn relay sandbox](Backend/docs/OPERATIONS.md#verified-sepay-sandbox-delivery).

```bash
export SPRING_DATASOURCE_URL="jdbc:postgresql://127.0.0.1:$PGPORT/stayfinder_demo"
export SPRING_DATASOURCE_USERNAME="$PGUSER" SPRING_DATASOURCE_PASSWORD="$PGPASSWORD"
export JWT_SECRET_BASE64="$(openssl rand -base64 32)"
export CORS_ALLOWED_ORIGINS=http://localhost:8081,http://localhost:8082
(cd Backend && bash ./mvnw spring-boot:run)
```

Ở terminal khác, kiểm tra health rồi chạy frontend. Với thiết bị Android thật, dùng địa chỉ LAN phù hợp với thiết bị. Với trình giả lập Android, có thể dùng `http://10.0.2.2:8080`.

```bash
curl --fail http://127.0.0.1:8080/actuator/health
(cd Frontend && npm ci && \
  EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8080 EXPO_PUBLIC_PRICE_API_BASE_URL=mock \
  npm run web -- --host localhost --port 8081)
```

Mở `http://localhost:8081`, chọn phòng còn trống và ngày ở rồi bấm **So sánh giá**. Với `mock`, bạn có thể đổi giữa **Cả hai có giá** và **Agoda chưa trả giá**. Chọn **Tiếp tục đặt với StayFinder** để giữ phòng và tạo mã SePay theo giá do Spring tính.

## 2. Chuẩn bị ba vai trò và dữ liệu

1. Đăng ký ba tài khoản demo bằng giao diện. Dùng địa chỉ riêng cho Admin, người sẽ nộp hồ sơ Partner, và khách đặt phòng.
2. Khởi tạo Admin một lần bằng quyền quản trị database demo. Trong một terminal có `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` của database demo, nhập chính xác email đã đăng ký. Lệnh chỉ tác động tài khoản khớp email nếu database là `stayfinder_demo` và chưa có Admin. Sau khi nhận `UPDATE 1`, đăng nhập lại.
3. Từ hồ sơ của tài khoản ứng viên, nhập tên doanh nghiệp và mô tả, rồi gửi hồ sơ đối tác. Đăng nhập Admin, mở **Hàng đợi kiểm duyệt**, duyệt hồ sơ và đăng nhập lại bằng tài khoản Partner để nhận phiên với quyền mới.
4. Partner tạo chỗ nghỉ và một phòng sử dụng danh mục đã seed. Chọn phòng `AVAILABLE`, giá nguyên VND và sức chứa ít nhất hai khách. Admin duyệt chỗ nghỉ sau lần chỉnh sửa phòng cuối cùng. Khách tìm theo tên chỗ nghỉ và chọn ngày ở tương lai.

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

Hợp đồng payload và mã phản hồi nằm trong [OpenAPI](Backend/docs/openapi.yaml). Dùng phiên trình duyệt riêng cho từng vai trò để chuyển cảnh khi bảo vệ. Chuẩn bị một chỗ nghỉ đã duyệt từ trước để có sẵn dữ liệu khi trình diễn thanh toán, sau đó tạo một chỗ nghỉ khác để minh họa kiểm duyệt.

## 3. Kịch bản trình diễn và bằng chứng

| Kịch bản | Điều cần quan sát |
| --- | --- |
| Phân quyền | Đăng ký tạo `CUSTOMER`. Admin duyệt hồ sơ. Partner đăng nhập lại rồi mở dashboard và xem đúng các chỗ nghỉ thuộc tài khoản của mình. |
| Chuẩn bị phòng | Partner thêm phòng. Admin thấy chỗ nghỉ chờ duyệt. Khách thấy chỗ nghỉ trong kết quả tìm kiếm sau khi đã duyệt. |
| Thanh toán thành công | Khách tạo booking, kiểm tra tổng tiền VND rồi tạo mã SePay. Dùng CLI sandbox và relay theo runbook để mô phỏng đúng số tiền. Booking chuyển `CONFIRMED`, Partner thấy đơn trong danh sách và Admin kiểm tra thống kê. |
| Đơn hết hạn | Tạo đơn thứ hai, chờ hết hạn giữ chỗ, rồi kiểm tra đơn chuyển `CANCELLED` và checkout ngừng hiển thị hướng dẫn chuyển khoản. Có thể đặt cấu hình `STAYFINDER_BOOKING_HOLD_MINUTES=1` cho buổi diễn tập riêng để rút ngắn thời gian chờ. |
| Tranh cùng một phòng | Chạy ca `ownershipCapacityAndConcurrentBookingAreEnforcedByPostgres`. Hai yêu cầu cùng khoảng ngày chỉ tạo một booking, yêu cầu còn lại nhận HTTP 409. |
| Lặp webhook | Chạy ca tích hợp webhook của backend hoặc phát lại cùng giao dịch sandbox theo runbook. Kiểm tra số payment thành công và thay đổi trạng thái sau lần phát lại. |

Tách cơ sở dữ liệu kiểm thử `stayfinder_test` khỏi `stayfinder_demo`. Nếu dùng container ở trên, có thể tạo database thứ hai bằng `docker exec stayfinder-demo-db createdb -U stayfinder_demo stayfinder_test`. Dùng lại các biến `PG*` của container để chạy:

```bash
bash Backend/scripts/test-database.sh
```

Giữ báo cáo Maven và ảnh trạng thái booking đã che thông tin tài khoản, token và dữ liệu người dùng. Lưu kết quả theo commit đã demo. Chế độ USD chạy khi không có API URL và mô phỏng dữ liệu khách. Bằng chứng API, PostgreSQL và SePay thuộc kịch bản VND riêng. Hai chức năng mô phỏng trong chế độ demo là so sánh nguồn giá bên ngoài và các phương thức thanh toán ngoài SePay.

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
