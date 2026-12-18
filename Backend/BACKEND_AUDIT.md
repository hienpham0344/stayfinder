# StayFinder — Báo cáo Kiến trúc, Bảo mật và Nghiệm thu Backend

Phạm vi nghiệm thu: Backend Java 21 / Spring Boot / PostgreSQL 16 phục vụ đầy đủ 3 vai trò (`CUSTOMER`, `PARTNER`, `ADMIN`), tổng hợp báo giá OTA (`SANDBOX` / `LIVE`), đặt phòng đơn (`quantity = 1`) với khóa giá tại Checkout, thanh toán VietQR / SePay có chữ ký HMAC-SHA256, sổ cái đối soát bất thường & hoàn tiền, khuyến mãi đối tác và điểm thưởng tích lũy.

## 1. Tổng quan trạng thái bàn giao và chỉ số kiểm chứng

- **Schema & Migration (`000`–`011`, `12` bản SQL migration):** Quản lý qua `scripts/migrate-database.py` (PostgreSQL advisory lock `7368279453`, bảng `stayfinder_meta.schema_migrations`) và đối chiếu toàn vẹn `12/12` SHA-256 (`src/main/resources/db/migrations.sha256`) ngay khi khởi động qua `SchemaMigrationVerifier` (`VERIFY_MIGRATIONS=true`). Tùy chọn `--record-only` bắt buộc đi kèm `--baseline-up-to <prefix>` để không bao giờ đánh dấu nhầm migration chưa thực thi. Bộ kiểm thử migration độc lập `scripts/test-migrations.py` đạt **`11/11` ca**.
- **Hợp đồng API (`docs/openapi.yaml`):** **`84` OpenAPI paths, `97` operations, `76` schemas**, đồng bộ 100% với toàn bộ route Spring Boot (`python3 -B scripts/generate-openapi.py --check`). Mọi API công khai trả về phong bì `ApiResponse<T>`, không làm lộ JPA Entity hay stack trace nội bộ.
- **Bộ kiểm thử tự động (`333+` bài test trên `61` test suites, `0` lỗi, `0` skip):** Bao gồm unit test, MockMvc/Security HTTP test và kiểm thử tích hợp + đua tranh đồng thời trực tiếp trên PostgreSQL 16 (`BackendIntegrationTest`, `PostgresRaceIntegrationTest`, `PartnerReviewIntegrationTest`, `PaginationContractMockMvcTest`, `Wave1BackendRemediationUnitTest`). Ngân sách câu lệnh SQL được đo trực tiếp qua JDBC `DataSource` proxy (bắt trọn cả Hibernate ORM lẫn `NamedParameterJdbcTemplate`).
- **Hiệu năng & Đối soát 3 vai trò:** Toàn bộ 6 workload đọc quản trị (`partner-statistics`, `partner-bookings`, `partner-payments`, `admin-statistics`, `admin-bookings`, `admin-payments`) trên tập dữ liệu 100.000 đơn đạt ngân sách **`p95 < 300 ms`** (`passed: true` / `latency_budget_met: true` trong [operations-optimized-summary.json](docs/evidence/operations-optimized-summary.json) và [performance-operations-optimized.json](docs/evidence/performance-operations-optimized.json)). Luồng E2E 3 vai trò + OTA + SePay được ghi nhận tại [three-role-qa.md](docs/evidence/three-role-qa.md) và [sepay-sandbox-e2e.json](docs/evidence/sepay-sandbox-e2e.json).

| Hạng mục kiến trúc | Trạng thái nghiệm thu | Giới hạn phạm vi học thuật được giữ minh bạch |
| --- | --- | --- |
| Schema & Migration (`000`–`011`) | Đạt (`12/12` SHA-256 + `11/11` migration tests) | Không dùng destructive down-migration; rollback dùng bản sao lưu trước nâng cấp |
| Auth, JWT, RBAC & Rate Limit | Đạt (đối chiếu `enabled`/`role`/`auth_version` mỗi request) | Rate limiter và Caffeine cache theo từng JVM instance |
| Tìm kiếm, OTA Price Comparison & Gợi ý | Đạt (nhãn `SANDBOX`/`LIVE` trung thực, `bestValue` thuần số học) | Mỗi đơn đặt `1` phòng vật lý (`quantity = 1`); gợi ý heuristic tất định (không dùng AI ngoài) |
| Đặt phòng, Concurrency & Khóa giá | Đạt (khóa `accommodation -> room` + GiST exclusion + `expectedTotalPrice`) | Múi giờ lịch lưu trú chuẩn hóa theo `Asia/Ho_Chi_Minh` |
| SePay Webhook, Bất thường & Hoàn tiền | Đạt (`HTTP 200` + sổ cái anomaly/refund + hủy đơn `CONFIRMED` trước check-in) | Quản trị viên xác nhận hoàn tiền trên sổ cái (`PaymentStatus.REFUNDED`), không gọi API chi hộ ngân hàng thật |
| Giao diện & API 3 vai trò (`CUSTOMER`/`PARTNER`/`ADMIN`) | Đạt đồng bộ toàn diện với Expo Frontend (`39` static routes) | Triển khai local / sandbox phục vụ bảo vệ khóa luận |

---

## 2. Phân tầng kiến trúc, Bảo mật và Quản lý phiên (`CUSTOMER`, `PARTNER`, `ADMIN`)

- **Phân tầng nghiêm ngặt (`Controller -> Service -> Repository`):** Controller chỉ xử lý HTTP, Bean Validation (`@Valid`), phân trang (`Paging.MAX_OFFSET = 10_000`) và ánh xạ `ApiResponse<T>`. Nghiệp vụ, kiểm tra quyền sở hữu và ranh giới `@Transactional` nằm hoàn toàn tại tầng Service.
- **Xác thực JWT & Thu hồi phiên tức thì (`auth_version`):** Đăng ký mới luôn tạo `CUSTOMER`. Mỗi request có JWT đều đối chiếu trạng thái `enabled`, `role` và `auth_version` trong PostgreSQL (`JwtAuthenticationFilter`). Đăng xuất (`POST /api/auth/logout`), đổi mật khẩu, thay đổi vai trò hoặc khóa tài khoản đều tăng `auth_version`, vô hiệu hóa ngay lập tức mọi token cũ.
- **Bảo vệ đổi mật khẩu & BCrypt chống dò tài khoản:** `PUT /api/users/me/password` trả về **`400 VALIDATION_ERROR`** (không trả `401`) khi người dùng nhập sai mật khẩu hiện tại để tránh làm ứng dụng khách xóa nhầm phiên đăng nhập hợp lệ. Đăng nhập vào tài khoản không tồn tại hoặc bị khóa vẫn chạy BCrypt giả để chống timing enumeration.
- **Chống giả mạo IP & Giới hạn tốc độ:** Mặc định bỏ qua `X-Forwarded-For` (`AUTH_FORWARD_HEADERS_STRATEGY=none`) trừ khi cấu hình regex reverse proxy tin cậy; giới hạn đăng nhập/đăng ký qua bộ nhớ Caffeine có trần dung lượng.
- **Hệ quả tức thì khi khóa Partner & Chống tự đặt/tự đánh giá:** Khi Admin khóa tài khoản Partner (`enabled = false`), toàn bộ chỗ nghỉ và phòng của Partner lập tức bị loại khỏi tìm kiếm công khai, trang chi tiết, tra cứu phòng và tạo booking, đồng thời được kiểm tra lại dưới khóa phòng khi xác nhận thanh toán (nếu bị khóa giữa lúc đang giữ chỗ sẽ tự mở ca hoàn tiền `BOOKING_CONFIRMATION_BLOCKED`). Partner bị chặn đặt phòng hoặc viết đánh giá trên chính chỗ nghỉ của mình (`403 Forbidden`). Tài khoản Partner từng bị hạ quyền về `CUSTOMER` có thể nộp lại hồ sơ đăng ký đối tác mới.
- **Bộ phân loại lỗi toàn vẹn an toàn null:** `IntegrityViolationClassifier` xử lý an toàn trường hợp PostgreSQL trigger trả về `constraint == null` trên `SQLSTATE 23503`/`23514`, luôn ánh xạ về mã lỗi miền chuẩn xác thay vì ném `NullPointerException`.

---

## 3. Danh mục, Tìm kiếm, So sánh giá OTA và Gợi ý chỗ nghỉ

- **Tìm kiếm khớp đúng phòng (`matchedRoomId` / `matchedPrice`):** Truy vấn server-side lọc đồng thời tên/địa chỉ, loại hình, tiện nghi, khoảng giá, sức chứa khách và ngày không trùng lịch, trả về mức giá thấp nhất của **phòng thực sự thỏa mãn đồng thời mọi điều kiện** kèm tie-breaker ổn định theo UUID.
- **So sánh giá OTA công bằng & minh bạch (`PriceComparisonService`):**
  - Tự động gắn `dataMode = "SANDBOX"` khi bất kỳ URL nhà cung cấp nào trỏ tới loopback/localhost/`.local` (và `"LIVE"` khi kết nối nguồn ngoài).
  - Kiểm tra phương trình số học `pricePerNight * nights + taxesAndFees == totalPrice` từ nhà cung cấp (sai lệch chuyển sang `PROVIDER_ERROR`).
  - Huy hiệu `bestValue` được tính thuần túy từ tổng giá `AVAILABLE` thấp nhất giữa `STAYFINDER`, `Booking.com` và `Agoda`; cờ `refundable` của StayFinder phản ánh chính xác chính sách `checkIn > today`.
- **Hệ gợi ý loại trừ lịch sử đã biết (`RecommendationService`):** Xếp hạng tối đa `200` chỗ nghỉ `ACTIVE` dựa trên `50` tương tác gần nhất (sắp xếp theo thời gian thực tế, dùng giá snapshot lúc đặt phòng và trung vị chẵn chính xác cho ngân sách), **loại trừ các chỗ nghỉ khách đã từng ở hoặc đã lưu Wishlist** (chỉ fallback khi danh mục nhỏ đã được xem hết 100%).
- **Bộ đệm Caffeine một instance (`application.yaml`):**
  - Chi tiết chỗ nghỉ (`AccommodationDetailDto`): **TTL `30` giây** (`CACHE_DETAIL_TTL_SECONDS=30`, tối đa `2.000` bản ghi), khóa gồm `id + version`, kiểm tra trạng thái `ACTIVE` & `owner.enabled` dưới snapshot `REPEATABLE_READ` và xóa cache sau khi transaction commit.
  - Danh mục metadata (`accommodation_type`, `features`, `room_type`): **TTL `60` giây** (`CACHE_METADATA_TTL_SECONDS=60`, tối đa `100` bản ghi).
  - Tuyệt đối không cache tình trạng phòng trống, quyền hạn, số dư điểm, đơn đặt phòng hay thanh toán.

---

## 4. Đặt phòng, Chống đua tranh (Concurrency), Khuyến mãi và Khóa giá

- **Thứ tự khóa nhất quán & Ràng buộc GiST PostgreSQL:** Cả thao tác sửa chỗ nghỉ/phòng của Partner lẫn tạo đơn đặt phòng đều khóa theo thứ tự `accommodation -> room`, ngăn booking đang chờ khóa sử dụng dữ liệu phòng vừa bị chuyển về `PENDING`. Ràng buộc `EXCLUDE USING gist` trong `004_booking_invariants.sql` đảm bảo ở mức cơ sở dữ liệu không thể tồn tại hai đơn giữ chỗ/xác nhận trùng khoảng ngày trên cùng một phòng vật lý (`409 Conflict`).
- **Khóa giá tại Checkout (`expectedTotalPrice`):** `CreateBookingRequest` nhận trường tùy chọn `@Positive BigDecimal expectedTotalPrice`. Nếu tổng tiền server tính tại thời điểm chốt khóa khác với báo giá khách vừa xem, API từ chối với `409 CONCURRENT_UPDATE` để Frontend làm mới báo giá thay vì âm thầm thu mức giá mới.
- **Bản chụp thương mại bất biến (Commercial Snapshots):** Tên chỗ nghỉ, địa chỉ, tên phòng, đơn giá đêm và mức giảm giá khuyến mãi/voucher được lưu thành snapshot riêng tại thời điểm đặt, giữ nguyên lịch sử đơn cũ khi Partner cập nhật giá về sau.
- **Khuyến mãi đối tác & Giới hạn theo người dùng (`009_partner_promotions.sql`):** Kiểm tra hạn hiệu lực, giá trị đơn tối thiểu, tổng quota toàn cục và **giới hạn số lượt dùng trên mỗi khách hàng** (`stayfinder.promotion.max-per-user=1` theo mặc định). Truy vấn danh sách mã khuyến mãi của Partner dùng câu gộp batch summary, triệt tiêu hoàn toàn lỗi N+1 (`2N + M` câu SQL).

---

## 5. Thanh toán SePay, Xử lý Bất thường (`HTTP 200`), Hủy đơn hoàn tiền & Đánh giá

- **Chặn phát hành lệnh thanh toán "chết" & Dữ liệu VietQR:** `PaymentServiceImpl.create()` và `pending()` từ chối cấp mã thanh toán (`503 PAYMENT_INTAKE_UNAVAILABLE`) nếu hệ thống chưa cấu hình cả `SEPAY_WEBHOOK_SECRET` lẫn luồng đối soát `VERIFIED_SHARED`, và từ chối đơn đã hết hạn giữ chỗ (`409`). `PaymentResponse` trả đầy đủ `receivingBankCode` và `qrImageUrl` (`https://qr.sepay.vn/img?...`) cùng thông tin tài khoản nhận để Frontend dựng mã VietQR SVG chuẩn ISO/IEC 18004.
- **Xác thực HMAC-SHA256 & Ghi nhận Webhook (`HTTP 200` + Sổ cái đối soát):**
  - Mọi webhook hợp lệ đều xác thực chữ ký HMAC-SHA256 trên `<timestamp>.<raw_body>` (cửa sổ `300` giây) và chống trùng lặp theo `providerTransactionId` trên bảng `payment_incoming_transfers`.
  - Khi ngân hàng bỏ trống trường `code`, `SepayWebhookProcessor` tự động trích xuất mã `SF...` không mơ hồ từ nội dung chuyển khoản (`content`/`description`). Các lỗi khóa/kết nối DB tạm thời (`TransientDataAccessException`, `CannotAcquireLockException`) được cho phép ném ra để cơ chế điều phối thử lại thay vì kẹt tiền vào hồ sơ lỗi.
  - Mọi giao dịch có chữ ký hợp lệ đều trả **`HTTP 200` (`{"success": true}`)** và phân loại chính xác:
    1. **Đúng số tiền & giữ chỗ còn hạn:** `Payment.status = SUCCESS`, `Booking.status = CONFIRMED`.
    2. **Chuyển dư tiền (`OVERPAID`, `transferAmount > booking.totalPrice`) & giữ chỗ còn hạn:** **Xác nhận ngay đơn đặt phòng (`CONFIRMED` / `PaymentStatus.SUCCESS`)** cho khách và đồng thời mở hồ sơ bất thường `OVERPAID` (`refundDueAmount = transferAmount - booking.totalPrice`) để Admin hoàn trả phần tiền thừa.
    3. **Chuyển thiếu tiền (`UNDERPAID`), chuyển muộn sau khi hết hạn/hủy (`LATE_PAYMENT`), đối tác bị khóa giữa chừng (`BOOKING_CONFIRMATION_BLOCKED`), hoặc không khớp mã đơn (`UNMATCHED`):** Giữ booking ở trạng thái chưa xác nhận và mở hồ sơ đối soát/hoàn tiền tương ứng trong `payment_anomalies` (kết thúc transaction xử lý trước khi ghi anomaly để không làm cạn connection pool).
- **Hủy đơn `CONFIRMED` trước ngày nhận phòng & Quy trình hoàn tiền (`011_audit_remediation_and_perf_indexes.sql`):**
  - Khách hàng được phép hủy đơn `CONFIRMED` **trước ngày nhận phòng (`today < checkIn` theo `Asia/Ho_Chi_Minh`)**; từ ngày nhận phòng trở đi API từ chối với `409 BOOKING_INVALID_STATE`.
  - Trong một giao dịch nguyên tử, hệ thống chuyển đơn sang `CANCELLED`, hoàn trả quota mã khuyến mãi đối tác và voucher điểm thưởng (`releaseConfirmed`), xóa dòng `booking_reward_outbox` chưa xử lý và mở hồ sơ `BOOKING_CANCELLED_REFUND` (`refundDueAmount = paidAmount`, hỗ trợ cả payment gắn transfer và `transferId IS NULL`).
  - Admin tra cứu toàn bộ giao dịch chuyển khoản (kể cả `OBSERVED_ONLY`) và hồ sơ bất thường (`LEFT JOIN`), bị chặn thao tác `DISMISS` khi còn `refundDueAmount > 0` và chặn hoàn tự động khi có `identityConflict`. Khi Admin hoàn tất lệnh hoàn tiền (`POST /api/admin/payment-refunds/{id}/complete`) đạt tổng `>= payment.amount`, trạng thái thanh toán chính thức chuyển sang **`PaymentStatus.REFUNDED`**.
- **Hoàn tất lưu trú, Điểm thưởng & Kiểm duyệt đánh giá:**
  - Đơn `CONFIRMED` tự động hoàn tất sau `12:00` trưa ngày trả phòng (`Asia/Ho_Chi_Minh`) qua worker có khóa thuê bao `FOR UPDATE SKIP LOCKED` + `claimToken` và cộng điểm idempotent (`floor(VND thực trả / 1.000)` qua `booking_reward_outbox`). Partner chỉ được hoãn thời điểm hoàn tất tối đa **`+24` giờ** tính từ mốc `12:00` ngày trả phòng gốc.
  - Chỉ chủ đơn `COMPLETED` mới được tạo đánh giá (tối đa 1 review/booking). Khi Partner đã gửi phản hồi chính thức (`010_partner_review_replies.sql`), khách không thể sửa lại nội dung review (`409`); khi Admin đã ẩn review vi phạm (`hidden = true`), khách bị chặn xóa review để đăng lại (`403`).

---

## 6. Tối ưu hóa Truy vấn Quản trị và Nghiệm thu Hiệu năng (`p95 < 300 ms`)

Trong quá trình kiểm định tải trên tập dữ liệu tổng hợp `100.000` booking/payment/ledger (`1.000` chỗ nghỉ, `10.000` phòng, `20` client đồng thời, `1.597.582` request đo lường thực tế qua 3 lượt × 300 giây), các điểm nghẽn đọc của Partner/Admin đã được xử lý triệt để:
1. **Loại bỏ phép nối nhân bản dòng & Tách kế hoạch truy vấn:** Chuyển các truy vấn phân trang/lọc trong `management` sang vị từ bán kết nối `EXISTS` kết hợp bảng chỉ mục quyền sở hữu đơn `booking_partner_owners` (`BookingPartnerOwner`) dưới snapshot `REPEATABLE_READ` (tránh nhân bản dòng khi một đơn có lịch sử nhiều giao dịch và loại bỏ generic prepared plan kém tối ưu trên bộ lọc `bookingId` nullable).
2. **Bảng tổng hợp ACID 64 phân mảnh & Chỉ mục bao phủ (`011_audit_remediation_and_perf_indexes.sql`):** Duy trì các bảng rollup `operations_booking_rollup` và `operations_payment_rollup` (64 shard, cập nhật tự động qua statement trigger bảo vệ bởi `pg_advisory_xact_lock` theo thứ tự cố định và `AFTER TRUNCATE` rebuild trigger) cùng hệ thống chỉ mục bao phủ theo quyền sở hữu, trạng thái và thứ tự `(created_at DESC, id DESC)`.

Kết quả benchmark vận hành được lưu tại [performance-operations-optimized.json](docs/evidence/performance-operations-optimized.json) và [operations-optimized-summary.json](docs/evidence/operations-optimized-summary.json): cả 6 workload đọc quản trị đều đạt `p95` xấu nhất chỉ **`15,59–19,56 ms`** so với ngân sách **`p95 < 300 ms`** (`admin-statistics` `15,59 ms`, `partner-statistics` `16,01 ms`, `admin-payments` `16,25 ms`, `partner-payments` `16,74 ms`, `admin-bookings` `18,83 ms`, `partner-bookings` `19,56 ms`; `passed: true` / `latency_budget_met: true`, `0` lỗi HTTP). Hướng dẫn tái lập đầy đủ cùng cấu hình kết nối Supabase Supavisor `:6543` (`&prepareThreshold=0`) được tài liệu hóa tại [OPERATIONS.md](docs/OPERATIONS.md).
