# StayFinder — Báo cáo Kiến trúc, Giao diện & Kiểm định Chất lượng Frontend

Phạm vi nghiệm thu: Ứng dụng đa nền tảng **Expo SDK 58 + React Native + Expo Router + TypeScript** (`Frontend/`) phục vụ cả 3 vai trò (`CUSTOMER`, `PARTNER`, `ADMIN`), vận hành thống nhất bằng tiền tệ **VND (`₫`)** trên cả hai chế độ **Offline Demo** (`EXPO_PUBLIC_API_BASE_URL` để trống) và **Live API** (kết nối Spring Boot + PostgreSQL 16 + OTA MockServers + SePay).

---

## 1. Chỉ số kiểm định kỹ thuật (Verification Scorecard)

| Cổng kiểm tra | Lệnh thực thi | Kết quả xác minh |
| --- | --- | --- |
| Kiểm tra kiểu tĩnh TypeScript | `npm run typecheck` (`tsc --noEmit`) | **`EXIT=0` (`0` lỗi kiểu trên toàn bộ codebase)** |
| Kiểm thử tự động Node ESM | `npm test` (`node --experimental-default-type=module --test --test-reporter=spec "**/*.test.mjs"`) | **`83/83` bài test đạt, `0` thất bại, `0` cảnh báo** |
| Đóng gói tĩnh Expo Router Web | `npx expo export --platform web --max-workers 1` | **`EXIT=0` (`39` tuyến tĩnh được bundle sạch vào `dist/`)** |
| Kiểm định E2E 3 vai trò + OTA + SePay | `python3 scripts/test-three-roles.py` / `python3 scripts/test-dev-payment.py` | Đồng bộ 100% hợp đồng DTO/enum giữa Frontend và Spring Boot |

---

## 2. Kiến trúc Phân tầng & Đồng nhất Hai chế độ (Offline Demo vs Live API)

Codebase tuân thủ nghiêm ngặt quy tắc tách lớp trong `AGENTS.md`:
- **`app/` (`39` static routes):** Chỉ đảm nhiệm định tuyến Expo Router, bảo vệ quyền truy cập theo vai trò (`CUSTOMER`, `PARTNER`, `ADMIN`) và xử lý hydration an toàn khi truy cập trực tiếp qua deep link / query string.
- **`components/` (modular `< 350 LOC`):** Tách biệt các primitive hệ thống thiết kế (`components/ui/`), luồng đặt phòng & VietQR (`components/booking/`), màn hình kết nối API thật (`components/live/`), biểu mẫu đối tác (`components/partner/`) và 5 phân hệ tài chính/kiểm duyệt quản trị (`components/admin/*`, mỗi file `<= 320 LOC`).
- **`services/`:** Tập trung toàn bộ giao tiếp HTTP và ánh xạ hợp đồng tại `api.ts`, `adminOpsApi.ts`, `roomPriceComparison.ts`, cùng tầng dữ liệu giả lập trung thực `demoManagementApi.ts` và `demoAdminOpsApi.ts` (không phân tán `fetch` trùng lặp trong component UI).
- **`state/` & `utils/`:** Quản lý trạng thái phiên đăng nhập bền vững (`sessionStorage.ts`, `LiveState.tsx`), tính giá, kiểm tra ngày theo múi giờ `Asia/Ho_Chi_Minh`, bộ sinh ma trận QR ISO/IEC 18004 (`qrCode.ts`) và bộ lọc/phân trang an toàn (`MAX_PAGINATION_OFFSET = 10_000`).

### Đồng nhất tiền tệ VND (`₫`) & Minh bạch chế độ Demo
- Toàn bộ catalog, tìm kiếm, so sánh giá, checkout, xác nhận đặt phòng và điểm thưởng ở chế độ **Offline Demo** đều sử dụng cùng đơn vị **VND (`₫`)** với chế độ **Live API** (không còn sự phân mảnh hai giao diện tiền tệ khác nhau).
- Khi chạy Offline Demo không có Backend, ứng dụng mặc định ở vai trò `CUSTOMER` và hiển thị rõ ràng thanh trạng thái **`OfflineDemoRoleBanner`** để người chấm chủ động chuyển sang chế độ xem thử giao diện `PARTNER` / `ADMIN`; số liệu thống kê demo (`computeStatistics(1)`) phản ánh chính xác `1x` số dòng thực tế trong bảng, và đánh giá khách gửi trong phiên Demo được hiển thị ngay trên trang chi tiết chỗ nghỉ.

---

## 3. Lưu trữ Phiên Bền vững, Bảo mật & Độ bền Mạng

- **Lưu trữ phiên đa nền tảng (`sessionStorage.ts`, `LiveState.tsx`):**
  - Trên iOS/Android gốc dùng **`expo-secure-store`**; trên Web dùng **`window.localStorage`** kèm cổng chờ `isHydrating` để không văng khỏi các trang yêu cầu đăng nhập khi bấm `F5` hoặc khi hệ điều hành di động tải lại app lúc khách chuyển sang ứng dụng ngân hàng quét QR.
  - Hàm `logout()` luôn xóa sạch phiên cục bộ trong khối `finally` kể cả khi mất kết nối mạng tới máy chủ.
  - Lỗi nhập sai mật khẩu hiện tại tại `/api/users/me/password` (`400 VALIDATION_ERROR`) được hiển thị trực tiếp trên biểu mẫu và được tách khỏi cơ chế tự động xóa phiên `401` toàn cục.
  - Kiểm tra độ dài mật khẩu tối thiểu `8` ký tự và tối đa **`72` byte UTF-8** (`validatePasswordBytes`) để tương thích chuẩn BCrypt với chuỗi tiếng Việt có dấu.
- **Thời hạn chờ `20 giây` trên mọi phương thức HTTP (`services/api.ts`):** Mọi lời gọi `GET`, `POST`, `PUT`, `PATCH`, `DELETE` đều gắn `AbortController` với hạn mức **`20.000 ms`**, hiển thị thông báo lỗi tiếng Việt rõ ràng và cho phép thử lại thay vì treo spinner vô hạn.
- **Polling thông minh theo vòng đời ứng dụng (`useBookingStatus.ts`):** Chỉ thăm dò trạng thái thanh toán khi màn hình đang ở tiền cảnh (`AppState === 'active'`), tự thực hiện thêm 1 lần kiểm tra cuối sau mốc `expiresAt` rồi dừng hẳn để tiết kiệm tài nguyên.

---

## 4. So sánh giá OTA Minh bạch, VietQR Ngoại tuyến & Hủy đơn Hoàn tiền

### 4.1. So sánh giá OTA trung thực (`ComparePricesModal.tsx`, `roomPriceComparison.ts`)
- **Huy hiệu `"Giá tốt nhất"` thuần số học:** Cờ `isBestValue` chỉ được bật khi `offer.totalStayPrice <= lowestTotal` trong tập báo giá `AVAILABLE` — không bao giờ gán cứng `bestValue: true` cho StayFinder khi báo giá của Booking.com hoặc Agoda rẻ hơn.
- **Nhãn nguồn dữ liệu trung thực (`dataMode`):** Tôn trọng trường `response.dataMode` (`'SANDBOX' | 'LIVE'`) từ Backend (mặc định `'SANDBOX'` trên các địa chỉ loopback/localhost/`.local`), hiển thị rõ huy hiệu **"Dữ liệu mô phỏng (Sandbox OTA)"** và loại bỏ các nhà cung cấp không có hợp đồng tích hợp.
- **Chịu lỗi từng nhà cung cấp:** Khi một nguồn OTA phản hồi chậm hoặc tắt giữa chừng, các nguồn còn lại vẫn hiển thị bình thường kèm nút **"Thử lại"** và thông điệp lỗi đã được làm sạch (không lộ mã lỗi HTTP thô).

### 4.2. Khóa giá Checkout, VietQR SVG chuẩn ISO/IEC 18004 & Địa chỉ Simulator Động
- **Khóa giá & Thông tin khách (`LiveCheckoutDraft.tsx`):** Hiển thị đầy đủ thẻ **Thông tin khách đặt phòng** (họ tên, email, số điện thoại, liên kết cập nhật hồ sơ và ghi chú tùy chọn) và gửi `expectedTotalPrice: quote.totalPrice` trong `POST /api/bookings`. Nếu giá thay đổi đồng thời (`HTTP 409`), giao diện tự động tải lại báo giá mới và thông báo rõ cho khách.
- **Mã VietQR SVG tự chủ ngoại tuyến (`qrCode.ts`, `SepayQrCard.tsx`):** Cài đặt bộ tạo mã QR thuần TypeScript theo chuẩn **ISO/IEC 18004** (Versions 1–10, mã sửa sai Reed-Solomon trên trường `GF(256)`, BCH format/version bits, đánh giá phạt 8 mặt nạ) kết hợp chuỗi EMVCo VietQR có CRC-16 vẽ qua `react-native-svg` (`<QrCodeSvg>`), đi kèm ảnh `payment.qrImageUrl` từ SePay và tự động fallback sang SVG ngoại tuyến khi không có Internet. Trang bị các nút **Sao chép 1 chạm (`>= 44dp`)** cho Số tài khoản, Số tiền nguyên VND và Mã thanh toán `SF...`.
- **Giải quyết địa chỉ Simulator theo mạng LAN (`resolveSepaySimulatorUrl`):** Tự suy diễn host của SePay Simulator từ `EXPO_PUBLIC_SEPAY_SIMULATOR_URL` hoặc host của `EXPO_PUBLIC_API_BASE_URL`; trên thiết bị di động thật, chặn các liên kết `127.0.0.1` chết và hướng dẫn chạy `bash dev.sh --lan`.
- **Màn hình xác nhận trung thực (`BookingConfirmationExperience.tsx`):** Bắt buộc đối chiếu đơn đặt phòng thực tế và hiển thị đúng trạng thái màu xanh (`CONFIRMED`), vàng hổ phách (`PENDING`) hoặc đỏ (`CANCELLED`).

### 4.3. Hủy đơn `CONFIRMED` trước ngày nhận phòng (`LiveBookingsExperience.tsx`, `BookingActionDialog.tsx`)
- Đơn `PENDING` đã quá hạn `expiresAt` được tách khỏi nhóm **"Sắp tới"** với nhãn **"Hết hạn giữ chỗ"** (ẩn nút Hủy dư thừa); voucher đang giữ trên đơn quá hạn cũng được giải thích rõ trạng thái trong ví ưu đãi.
- Đơn `CONFIRMED` có ngày nhận phòng sau ngày hiện tại tại Việt Nam (`checkIn > todayInHoChiMinh()`) hiển thị nút hủy kèm hộp thoại xác nhận **"Hủy đặt phòng & gửi yêu cầu hoàn tiền"**, kích hoạt `POST /api/bookings/{id}/cancel` để chuyển đơn sang `CANCELLED` và mở hồ sơ hoàn tiền cho Admin.

---

## 5. Hoàn thiện Đầy đủ 3 Vai trò (`CUSTOMER`, `PARTNER`, `ADMIN`)

1. **`CUSTOMER`:** Gợi ý cá nhân hóa, tìm kiếm/lọc/sắp xếp server-side, so sánh giá OTA công bằng, Wishlist có hoàn tác (Undo), đặt phòng khóa giá, quét mã VietQR / SePay, hủy đơn trước ngày nhận phòng, đổi điểm thưởng lấy voucher và đánh giá chuyến đi đã hoàn tất.
2. **`PARTNER` (`/partner/*`):** Đăng ký đối tác (bao gồm luồng **nộp lại hồ sơ** cho tài khoản từng bị hạ quyền về `CUSTOMER`), quản lý chỗ nghỉ với đầy đủ **tiện nghi (`featureIds`), tọa độ GPS (`latitude`/`longitude`)**, hỗ trợ URL ảnh `HTTPS` và loopback dev, cảnh báo chuyển về `PENDING` khi chỉnh sửa, huy hiệu **"Chờ duyệt lại"** trên danh sách phòng khi chỗ nghỉ cha đang chờ duyệt, quản lý mã khuyến mãi, theo dõi đơn đặt và phản hồi đánh giá khách hàng.
3. **`ADMIN` (`/admin/*`):**
   - **Trình kiểm tra chi tiết chỗ nghỉ & phòng (`admin/moderation.tsx`, `AdminPropertyInspection.tsx`):** Cho phép Admin xem trực tiếp ảnh bìa/thư viện ảnh, địa chỉ, tọa độ GPS, danh sách tiện nghi và bảng phòng/giá qua `GET /api/admin/accommodations/{id}` & `/rooms` ngay trước khi duyệt, với ô nhập lý do từ chối tách biệt theo từng hàng (`reasonsById`).
   - **Trung tâm Tài chính, Đối soát & Kiểm toán 5 Tab (`admin/bookings.tsx` `125 LOC` + `components/admin/*.tsx` `<= 320 LOC`):**
     * **Đơn đặt & Thanh toán:** Tra cứu toàn hệ thống có nhãn phân biệt rõ bộ lọc phía máy chủ và bộ lọc trên trang hiện tại.
     * **Đối soát & Bất thường (`AdminAnomaliesTab.tsx`):** Lọc đúng tập trạng thái Backend (`OPEN`, `REFUND_PENDING`, `REFUNDED`, `RESOLVED_MANUAL`, `APPLIED_TO_PAYMENT`, `DISMISSED`, `LEGACY_REVIEW`) và lý do (`BOOKING_CANCELLED_REFUND`, `UNDERPAID`, `OVERPAID`, `LATE_PAYMENT`, `UNMATCHED`, `DUPLICATE_PAYMENT`, `TRANSACTION_REUSED`, `IDENTITY_CONFLICT`, `BOOKING_CONFIRMATION_BLOCKED`); bắt buộc nhập `evidenceReference` (`1..255` ký tự) khi chốt `RESOLVE_MANUAL` và chặn tạo lệnh hoàn tiền khi có `identityConflict`.
     * **Hoàn tiền (`AdminRefundsTab.tsx`):** Lọc theo `PENDING`, `SUCCEEDED`, `FAILED` và xác nhận hoàn tất chuyển khoản hoàn tiền (`POST /api/admin/payment-refunds/{id}/complete`).
     * **Giao dịch chuyển khoản & Đối soát (`AdminTransfersReconTab.tsx`):** Đối chiếu sổ cái `APPLIED`, `EXCEPTION`, `DUPLICATE`, `OBSERVED_ONLY`, `RECORDED` và kích hoạt/theo dõi các phiên quét đối soát SePay.
     * **Kiểm toán & Hàng đợi lỗi (`AdminAuditJobsTab.tsx`):** Tra cứu nhật ký kiểm toán bất biến (`audit-logs`) và đẩy chạy lại (`requeue`) các tác vụ booking lifecycle hoặc reward outbox bị đưa vào `QUARANTINED`.

---

## 6. Trải nghiệm Di động, Tiếng Việt & Giới hạn Phạm vi Học thuật

- **Chuẩn hiển thị & Khả năng truy cập:** Hệ thống chữ `AppText` / `AppTextInput` hỗ trợ đầy đủ dấu tiếng Việt với fallback font an toàn (`font-display: swap`), độ tương phản màu đạt chuẩn đọc trên nền tối `#1D191A` / điểm nhấn kem `#F1E5C6` (giao diện khách) và bảng sáng độ tương phản cao (giao diện quản trị), vùng chạm đạt tối thiểu `44dp`, tôn trọng `SafeAreaView`, tránh bàn phím che khuất form và tôn trọng cấu hình `prefers-reduced-motion` của hệ điều hành.
- **Giới hạn phạm vi học thuật được giữ minh bạch:**
  - **Tồn kho một phòng vật lý mỗi đơn (`quantity = 1`):** Mỗi bản ghi `room` tương ứng 1 phòng cụ thể; luồng đặt nhiều phòng trong cùng một giỏ hàng nằm ngoài phạm vi đồ án hiện tại.
  - **Nguồn giá OTA mô phỏng trong môi trường phát triển/bảo vệ:** Các báo giá Booking.com và Agoda khi chạy cục bộ đến từ `MockServers` (`:8091`, `:8092`) với biến thiên tất định SHA-256 và luôn được gắn nhãn minh bạch `"Dữ liệu mô phỏng (Sandbox OTA)"` (không cào dữ liệu trái phép hay vượt tường chống bot của OTA thật).
  - **Phạm vi kiểm thử tự động Frontend:** Bộ `83/83` bài test kiểm chứng toàn diện logic trạng thái, định giá, VietQR ISO/IEC 18004, lưu trữ phiên, phân trang và hợp đồng API/enum trên Node ESM kết hợp `tsc --noEmit` và `expo export`; kiểm thử thao tác vật lý trên thiết bị Android/iOS thật được thực hiện thủ công qua Expo Go / `bash dev.sh --lan` thay vì framework E2E native tự động (Detox/Maestro).
