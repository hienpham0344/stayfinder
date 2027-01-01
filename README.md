# StayFinder

StayFinder is a full-stack accommodation booking platform with an Expo React Native + TypeScript app (`CUSTOMER`, `PARTNER`, `ADMIN`) and a Java 21 + Spring Boot + PostgreSQL 16 API. Guests discover personalized recommendations, sort and filter stays, compare direct StayFinder rates against OTA quotes, lock room prices at checkout, apply partner promotions and loyalty vouchers, pay via scannable VietQR / SePay sandbox, and cancel reservations before check-in. Partners manage properties, room rates, amenities, GPS coordinates, promo codes, bookings, and review replies. Admins inspect and moderate applications, listings, and reviews, manage accounts, and operate a 5-tab finance, anomaly, refund, reconciliation, and audit workspace.

[Quick start](#quick-start) · [How a booking works](#how-a-booking-works) · [Guest experience](#guest-experience) · [Partner workspace](#partner-workspace) · [Admin workspace](#admin-workspace) · [Manual & Docker setup](#run-all-three-roles)

## Try a booking

In the offline web demo (`EXPO_PUBLIC_API_BASE_URL` unset), both the catalog and OTA comparison run in a unified **VND (`₫`)** currency domain. Open **Search → Villa Azure Retreat → So sánh giá**. For **Deluxe Ocean View** (`1.000.000 ₫/đêm`), switch between **Cả hai có giá** and **Agoda chưa trả giá** to compare simulated Booking.com and Agoda totals in VND for your selected dates. Choose **Tiếp tục đặt với StayFinder**, keep a three-night stay, select **Premium Suite** at **`1.800.000 ₫/đêm`**, and enter sample guest details. The 3-night room subtotal is **`5.400.000 ₫`**; with cleaning and service fees (`250.000 ₫`), the total is **`5.650.000 ₫`**. Redeem **`2.500` points** (`250.000 ₫` discount) at checkout to bring the total to **`5.400.000 ₫`**, confirm the reservation, and open **My Bookings** to inspect or cancel the booking. [See the reservation in My Bookings](assets/readme/upcoming-booking.webp).

| Choose a room | Review the price | Get confirmation |
| :---: | :---: | :---: |
| [<img src="assets/readme/premium-suite.webp" width="250" alt="Premium Suite selection view">](assets/readme/premium-suite.webp) | [<img src="assets/readme/checkout.webp" width="250" alt="Demo checkout showing room subtotal, fees, reward discount, and total">](assets/readme/checkout.webp) | [<img src="assets/readme/confirmation.webp" width="250" alt="Booking confirmation screen with selected suite and stay dates">](assets/readme/confirmation.webp) |

*Note: Offline demo mode now uses unified VND (`₫`) pricing (`1.800.000 ₫/đêm` for Premium Suite); the archival screenshots above capture an earlier visual snapshot prior to VND unification.*

## Quick start

From a clean clone, start the complete local stack from the repository root (`./dev.sh` is executable `100755`):

```bash
./dev.sh
# or:
bash dev.sh
```

What the launcher handles automatically on a fresh machine:
- Runs `npm ci` (falling back to `npm install`) automatically if `Frontend/node_modules/.bin/expo` is not installed yet.
- Builds `MockServers` and `Backend` online via Maven Wrapper by default (pass `--offline` only when your `~/.m2` cache is already warm and you want `mvn -o`).
- Applies all **12 PostgreSQL migrations (`000`–`011`)** and idempotently seeds demo properties, HTTPS cover images, promotions, and 3 role accounts via `scripts/dev-seed.sql`.
- Connects to official SePay Cloud Sandbox CLI if installed and authenticated, or **automatically falls back to the built-in local signed-HMAC SePay simulator** (`STAYFINDER001` / `MB`) when SePay CLI, Test Mode login, or Internet access is unavailable.

Useful launcher flags:
- `bash dev.sh --offline-sepay` — explicit classroom / thesis-defense mode using the local signed-HMAC SePay simulator (`http://127.0.0.1:49518`) with zero external cloud dependency.
- `bash dev.sh --lan` — binds Backend, Simulator, and Expo to `0.0.0.0` and advertises your host LAN IP so physical phones on the same Wi-Fi can scan VietQR and open the simulator directly.
- `bash dev.sh --check` — verifies local prerequisites (`Java 21`, `PostgreSQL 16+`, `Node 22+`, `Maven`, `Expo`, and SePay CLI / offline fallback).
- `bash dev.sh --no-open` — starts all services without opening a browser tab automatically.

The launcher manages **6 local processes** and opens [http://127.0.0.1:49519](http://127.0.0.1:49519):

| Process | Address / Port | Purpose |
| --- | --- | --- |
| `PostgreSQL` | `127.0.0.1:49516` | Isolated `stayfinder_demo` cluster under `.local/stayfinder` with migrations `000`–`011` and `scripts/dev-seed.sql` |
| `StayFinder API` | `http://127.0.0.1:49517` | Spring Boot REST API for catalog, OTA price comparison, room holds, promos, rewards, VietQR metadata, and SePay webhooks |
| `Booking.com Mock` | `http://127.0.0.1:8091` | Auxiliary Spring Boot OTA quote simulator (`MockServers/booking`, deterministic SHA-256 Sandbox variance) |
| `Agoda Mock` | `http://127.0.0.1:8092` | Auxiliary Spring Boot OTA quote simulator (`MockServers/agoda`, deterministic SHA-256 Sandbox variance) |
| `SePay Simulator / Relay` | `http://127.0.0.1:49518` | Local signed-HMAC SePay payment simulator (or official SePay CLI cloud webhook relay when configured) |
| `Expo Web` | `http://127.0.0.1:49519` | Full 3-role web app (`CUSTOMER`, `PARTNER`, `ADMIN`) with persistent `localStorage` / `expo-secure-store` sessions |

> **Live degraded-mode testing:** `booking-mock-server` (`:8091`), `agoda-mock-server` (`:8092`), and `sepay-relay` are supervised as non-fatal auxiliary processes. Stopping an OTA mock server while `bash dev.sh` is running logs a single warning in the terminal while keeping PostgreSQL, StayFinder API, SePay Simulator, and Expo Web alive so you can test provider failure badges and **"Thử lại"** live.

### Seeded demo accounts (`scripts/dev-seed.sql`)

| Role | Email | Password | Pre-seeded data & workflows |
| --- | --- | --- | --- |
| `CUSTOMER` | `customer.demo@stayfinder.local` | `StayFinder@2026` | Includes 1 `COMPLETED` booking (`2,000,000 VND`) at **River Hotel · Demo** plus **`2,000` earned loyalty points** (with matching `reward_ledger` history) for immediate post-stay review and reward voucher redemption testing. |
| `PARTNER` | `partner.demo@stayfinder.local` | `StayFinder@2026` | Manages **River Hotel · Demo** and **Azure Villa · Demo** (6 rooms, HTTPS cover images), active promo code **`RIVER15`** (`15%` off orders from `500,000 VND`, capped at `1` redemption per customer by default), bookings, and review replies. |
| `ADMIN` | `admin.demo@stayfinder.local` | `StayFinder@2026` | Approves partner applications, inspects pending listings (photos, GPS, amenities, rooms), moderates reviews, manages accounts, and operates the 5-tab **Đơn đặt & Thanh toán** (`/admin/bookings`) finance & reconciliation center. |

Sign in as `customer.demo@stayfinder.local`, pick future dates, compare `STAYFINDER` vs `Booking.com` and `Agoda` quotes, apply **`RIVER15`** on **River Hotel · Demo**, and proceed to Checkout. Checkout displays an offline-capable ISO/IEC 18004 SVG VietQR code, 1-tap Copy buttons for Account Number, Exact VND Amount, and `SF...` Payment Code, and a shortcut to the SePay simulator (`http://127.0.0.1:49518` or LAN host). Submit an exact payment—or test `UNDERPAID`, `OVERPAID`, memo-only `content`, or `UNMATCHED` scenarios directly from the simulator UI. [Sandbox runbook](Backend/docs/OPERATIONS.md#verified-sepay-sandbox-delivery) · [Vietnamese UIT defense guide](DEMO.md)

Use `Ctrl+C` to stop all running processes cleanly; PostgreSQL state and credentials persist inside `.local/stayfinder`.

### Frontend-only offline demo

Install Node.js 22 LTS (`22.13+`) and run from the repository root:

```bash
cd Frontend
npm ci
npm run web -- --host localhost --port 8081
```

Open [http://localhost:8081](http://localhost:8081) with `EXPO_PUBLIC_API_BASE_URL` unset to explore the VND offline demo catalog, save wishlist items, test simulated checkout, and switch preview roles via the explicit Offline Demo Role Banner.

### Connect a price server

Configure `Frontend/.env` (from `Frontend/.env.example`) and restart Expo. Re-export static web builds after changing `EXPO_PUBLIC_*` variables.

| Configuration | Catalog | Room price comparison |
| --- | --- | --- |
| Both URLs empty | Offline VND demo catalog | Offline client simulation (`SANDBOX` badge, balanced deterministic spread, **Cả hai có giá** / **Agoda chưa trả giá** toggles) |
| Only `EXPO_PUBLIC_PRICE_API_BASE_URL` set | Offline VND demo catalog | Standalone price server (`/api/rooms/{roomId}/offers`) |
| `EXPO_PUBLIC_API_BASE_URL` set and `EXPO_PUBLIC_PRICE_API_BASE_URL` empty or equal to Backend URL | Spring Boot | Live Backend aggregation (`/api/accommodations/{accommodationId}/price-comparison`) querying `STAYFINDER` plus `Booking.com` (`:8091`) and `Agoda` (`:8092`) in parallel |
| Spring URL and `EXPO_PUBLIC_PRICE_API_BASE_URL=mock` | Spring Boot | Client-side deterministic OTA simulation for the selected Spring room and dates |
| Both set to distinct HTTP(S) origins | Spring Boot | Custom price server queried with Spring accommodation and room UUIDs |

```dotenv
EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8080
EXPO_PUBLIC_PRICE_API_BASE_URL=http://127.0.0.1:8080
```

### Honest OTA price comparison (`SANDBOX` vs `LIVE`)

- **Non-rigged deterministic Sandbox variance:** Local `MockServers/booking` (`:8091`) and `MockServers/agoda` (`:8092`) compute independent SHA-256 variance (`0.86x..1.14x` nightly factor plus provider taxes/fees, verifying `pricePerNight * nights + taxesAndFees == totalPrice`) over `accommodationId:roomId:checkIn:checkOut`. Across rooms and date ranges, StayFinder wins some quotes while Booking.com or Agoda genuinely undercut StayFinder on others.
- **Transparent `dataMode` & numerical `"Giá tốt nhất"`:** When any provider URL points to loopback/localhost/`.local`, Backend returns `dataMode: "SANDBOX"` and Frontend renders **"Dữ liệu mô phỏng (Sandbox OTA)"**. Both Backend and Frontend assign `bestValue` (`"Giá tốt nhất"`) strictly to the numerical lowest `AVAILABLE` total stay price—never hardcoded to StayFinder.

## How a booking works

| Step | What someone does | What StayFinder does |
| --- | --- | --- |
| 1. Approve a partner | A signed-in `CUSTOMER` (including previously demoted partners) submits a partner application; `ADMIN` reviews it in **Hàng đợi kiểm duyệt**. | Approval grants `PARTNER` and bumps `auth_version` so re-login issues fresh role permissions. |
| 2. Publish & inspect a property | The partner creates a listing with amenities, GPS coordinates, HTTPS (or dev loopback) photos, rooms, and optional promo codes. `ADMIN` inspects full property details and rooms before approving. | Approved listings become `ACTIVE`. Editing property metadata or rooms transitions the listing back to `PENDING` for re-moderation; disabling a partner hides all their listings immediately. |
| 3. Find & compare a room | The guest browses **"Gợi ý dành cho bạn"** (which excludes already-favorited/booked properties and weights recent stays by snapshot price) or searches with filters and server-side sorting, then opens **So sánh giá**. | Search returns the lowest rate among rooms matching dates, guest capacity, and price bounds. Price comparison queries Booking.com and Agoda in parallel with `"Thử lại"` degraded recovery. |
| 4. Lock price & hold room | The guest reviews **Thông tin khách đặt phòng**, optionally applies a promo code (`1` use per user by default) and/or reward voucher, and submits `POST /api/bookings` with `expectedTotalPrice`. | Backend locks `accommodation -> room`, enforces the PostgreSQL GiST exclusion constraint against date overlaps, rejects stale prices with `409 Conflict` (triggering automatic quote refresh), and holds the room as `PENDING` (15-minute default). |
| 5. Pay via VietQR / SePay | Checkout renders an offline ISO/IEC 18004 SVG VietQR + SePay `qrImageUrl`, 1-tap Copy actions, persistent auth session, and simulator link (`:49518` or LAN host). | Valid HMAC-signed webhooks return `HTTP 200`: exact payment confirms (`CONFIRMED` / `SUCCESS`); `OVERPAID` **confirms the booking** and opens an `OVERPAID` partial-refund anomaly case; `UNDERPAID`, expired-hold `LATE_PAYMENT`, and `UNMATCHED` transfers stay unconfirmed and open reconciliation/refund cases. Unambiguous `SF...` codes in bank transfer `content` are extracted automatically even if `code` is omitted. |
| 6. Cancel pre-check-in or complete & review | Before check-in (`today < checkIn` in `Asia/Ho_Chi_Minh`), a customer can cancel a paid `CONFIRMED` booking; otherwise completed stays unlock ratings/reviews after `12:00` noon on check-out day. | Pre-check-in paid cancellation transitions the booking to `CANCELLED`, releases `USED`/`RESERVED` promo and voucher quota, clears unprocessed reward outbox rows, and opens a `BOOKING_CANCELLED_REFUND` case. Admin completes the refund in **Đối soát & Bất thường → Hoàn tiền**, transitioning `Payment.status` to `REFUNDED`. |

### Checkout, webhook anomalies, and refund lifecycle

```mermaid
sequenceDiagram
    actor Guest
    participant App as StayFinder App
    participant API as Spring Boot API
    participant DB as PostgreSQL 16
    participant Pay as SePay / Local Simulator

    Guest->>App: Review quote & submit checkout
    App->>API: POST /api/bookings (expectedTotalPrice)
    API->>DB: Lock accommodation -> room, verify GiST non-overlap & price lock
    DB-->>API: Store PENDING booking + commercial snapshot + hold expiry
    API-->>App: PENDING booking (VND)
    App->>API: POST /api/bookings/{id}/payments
    API-->>App: SF... payment code, bank details, qrImageUrl (+ offline SVG VietQR)
    Guest->>Pay: Transfer (Exact / Overpaid / Underpaid / Memo-only SF...)
    Pay->>API: POST /api/payments/webhook/sepay (HMAC-SHA256)
    alt Exact amount & active hold
        API->>DB: Record transfer, payment SUCCESS, booking CONFIRMED
    else Overpaid & active hold
        API->>DB: Confirm booking + open OVERPAID partial-refund anomaly case
    else Underpaid, expired hold, or unmatched code
        API->>DB: Keep unconfirmed + open UNDERPAID / LATE_PAYMENT / UNMATCHED case
    end
    API-->>Pay: HTTP 200 {"success": true}
    opt Customer cancels CONFIRMED booking before check-in (today < checkIn)
        App->>API: POST /api/bookings/{id}/cancel
        API->>DB: Set CANCELLED, release promo/voucher, open BOOKING_CANCELLED_REFUND case
        API->>DB: Admin creates & completes refund -> PaymentStatus.REFUNDED
    end
```

| Scenario | Expected result |
| --- | --- |
| Two guests book the same physical room for overlapping dates | One holds the room; the concurrent request receives `409 Conflict` (enforced by row locks + PostgreSQL GiST exclusion constraint). |
| Room rate or promo changes while guest is on Checkout | `expectedTotalPrice` mismatch returns `409 Conflict` (`CONCURRENT_UPDATE`); Frontend refreshes the quote and notifies the guest in Vietnamese. |
| Customer reuses a single-use-per-customer promo code | Rejected with `409 Conflict` (`stayfinder.promotion.max-per-user=1` by default), preventing one user from exhausting global promo quota. |
| Local simulator sends `UNDERPAID`, `OVERPAID`, memo-only `content`, or `UNMATCHED` | `UNDERPAID` stays unconfirmed + opens refund case; `OVERPAID` **confirms booking** + opens partial-refund case; memo-only `SF...` confirms normally; `UNMATCHED` is logged for Admin reconciliation. |
| Customer cancels a paid `CONFIRMED` booking before check-in (`today < checkIn`) | Booking transitions to `CANCELLED`, promo & reward voucher are released, `BOOKING_CANCELLED_REFUND` case opens, and Admin completion marks the payment `REFUNDED`. |

[Demo walkthrough and defense scenarios](DEMO.md#3-kịch-bản-trình-diễn-và-bằng-chứng) · [Three-role QA evidence](Backend/docs/evidence/three-role-qa.md) · [Operations & SePay runbook](Backend/docs/OPERATIONS.md) · [SePay E2E evidence](Backend/docs/evidence/sepay-sandbox-e2e.json)

## Guest experience

**Home → Search → Property → Compare Prices → Room selection → Guest details → Checkout (VietQR) → Confirmation → My Bookings**

Home highlights personalized recommendations under **"Gợi ý dành cho bạn"** (filtering out properties the user already booked or saved), while Search combines destination, date, guest capacity, price, category, and amenity filters with server-side sorting (**Mới nhất**, **Giá thấp → cao**, **Giá cao → thấp**, **Tên A → Z**). Sessions persist securely across browser refreshes and mobile banking app switches via `expo-secure-store` (native) and `localStorage` (web).

| Discover stays | Filter results | Inspect the property |
| :---: | :---: | :---: |
| [<img src="assets/readme/home.png" width="250" alt="Home with destination search and featured stays">](assets/readme/home.png) | [<img src="assets/readme/search.png" width="250" alt="Search results with accommodation rates and filters">](assets/readme/search.png) | [<img src="assets/readme/room.png" width="250" alt="Villa Azure Retreat with amenities and booking action">](assets/readme/room.png) |

| Compare rates | Compare room types | Enter guest details |
| :---: | :---: | :---: |
| [<img src="assets/readme/compare-prices.webp" width="250" alt="Price comparison sheet before room selection">](assets/readme/compare-prices.webp) | [<img src="assets/readme/room-selection.png" width="250" alt="Room selection showing Deluxe Ocean View and Premium Suite">](assets/readme/room-selection.png) | [<img src="assets/readme/guest-info.webp" width="250" alt="Guest information form with selected property, room, and stay dates">](assets/readme/guest-info.webp) |

| Track an upcoming stay | Review a completed stay |
| :---: | :---: |
| [<img src="assets/readme/upcoming-booking.webp" width="250" alt="Reservation in My Bookings">](assets/readme/upcoming-booking.webp) | [<img src="assets/readme/bookings.png" width="250" alt="My Bookings showing a completed stay and Write a Review action">](assets/readme/bookings.png) |

## Partner workspace

**Apply (or re-apply) for access → Add/edit properties with GPS & amenities → Manage room rates & promotions → Track bookings & reply to reviews**

Partners sign in at `/auth/demo?mode=login` (e.g., `partner.demo@stayfinder.local` / `StayFinder@2026`) and land in `/partner`. **Chỗ nghỉ của tôi** (`/partner/properties`) edits descriptions, photos, amenities (`featureIds`), and GPS coordinates (`latitude`/`longitude`) with clear `PENDING` re-moderation warnings. **Phòng và bảng giá** (`/partner/rooms`) controls room rates, capacity, and availability (showing `"Chờ duyệt lại"` when the parent property awaits moderation). **Mã khuyến mãi** (`/partner/promotions`) manages promo codes such as `RIVER15`, while **Đơn đặt phòng** (`/partner/bookings`) and **Đánh giá từ khách** (`/partner/reviews`) track reservations, bounded completion deferral (capped at `+24h` from checkout cutoff), and official review replies.

| Properties and approval status | Rooms and nightly rates |
| :---: | :---: |
| [<img src="assets/readme/partner-properties.webp" width="480" alt="Partner property list with active and pending listings">](assets/readme/partner-properties.webp) | [<img src="assets/readme/partner-rooms.webp" width="480" alt="Partner room prices, capacity, and availability controls">](assets/readme/partner-rooms.webp) |

| Order details | Booking and revenue overview |
| :---: | :---: |
| [<img src="assets/readme/partner-bookings.webp" width="480" alt="Partner booking with room, stay dates, total, and status">](assets/readme/partner-bookings.webp) | [<img src="assets/readme/partner-overview.webp" width="480" alt="Partner overview with booking counts and received revenue">](assets/readme/partner-overview.webp) |

## Admin workspace

**Review applications → Inspect property photos/GPS/rooms → Operate 5-tab Finance/Anomalies/Refunds/Audit → Manage accounts & moderate reviews**

Admins sign in (e.g., `admin.demo@stayfinder.local` / `StayFinder@2026`) and land in `/admin`:
- **Tổng quan** (`/admin`): Platform-wide KPIs and verified revenue.
- **Đơn đặt & Thanh toán** (`/admin/bookings`): Modular 5-tab operations & finance center covering **Đơn đặt & Thanh toán**, **Đối soát & Bất thường** (`UNDERPAID`, `OVERPAID`, `BOOKING_CANCELLED_REFUND`, `LATE_PAYMENT`, `UNMATCHED` case resolution & refund creation), **Hoàn tiền** (`PENDING` → `SUCCEEDED` / `FAILED` refund completion updating `Payment.status` to `REFUNDED`), **Giao dịch chuyển khoản & Đối soát** (`APPLIED`, `EXCEPTION`, `DUPLICATE`, `OBSERVED_ONLY` ledger + SePay polling runs), and **Kiểm toán & Hàng đợi lỗi** (immutable audit logs + quarantined booking/reward outbox requeue).
- **Hàng đợi kiểm duyệt** (`/admin/moderation`): Partner applications, pending listings with an expandable **Property & Room Inspector** (cover photos, address, GPS coordinates, amenities, room table, and isolated per-row rejection reasons), and guest review moderation.
- **Người dùng và đối tác** (`/admin/users`): Role assignment and account locking (locking a Partner immediately hides their listings and blocks mid-hold confirmations).

| Partner applications | Properties awaiting approval |
| :---: | :---: |
| [<img src="assets/readme/admin-applications.webp" width="480" alt="Admin queue showing a pending partner application">](assets/readme/admin-applications.webp) | [<img src="assets/readme/admin-properties.webp" width="480" alt="Admin queue showing a property awaiting moderation">](assets/readme/admin-properties.webp) |

| Users and roles | Guest review moderation |
| :---: | :---: |
| [<img src="assets/readme/admin-users.webp" width="480" alt="Admin user list with account roles and status">](assets/readme/admin-users.webp) | [<img src="assets/readme/admin-reviews.webp" width="480" alt="Admin review queue with a sample guest review">](assets/readme/admin-reviews.webp) |

[<img src="assets/readme/admin-overview.webp" width="720" alt="Admin overview with system-wide booking totals and received revenue">](assets/readme/admin-overview.webp)

## Run all three roles

| | Offline web demo (`EXPO_PUBLIC_API_BASE_URL` unset) | Live API mode (`bash dev.sh` or manual Spring Boot) |
| --- | --- | --- |
| Data | Unified VND (`₫`) sample catalog & in-memory browser state | PostgreSQL 16 (`000`–`011` migrations) accounts, listings, bookings, promos, reviews, rewards, and finance ledgers |
| Roles | Guest journey (`CUSTOMER` default) + explicit Offline Demo Role Switcher banner for Partner/Admin UI preview | JWT + RBAC (`auth_version` session revocation) across `CUSTOMER`, `PARTNER` (`/partner`), and `ADMIN` (`/admin`) |
| Payment | Simulated VND checkout methods | Single-room VND bookings (`expectedTotalPrice` lock), VietQR + signed SePay / local HMAC simulator (`:49518`), anomaly & pre-check-in refund lifecycle |

For one-command grading, run `./dev.sh` (or `bash dev.sh --offline-sepay` / `bash dev.sh --lan`) as shown in [Quick start](#quick-start). To run every service manually in 4 terminals (optionally using the root Docker Compose PostgreSQL 16 container):

1. **Start PostgreSQL 16 & apply `000`–`011` migrations + demo seed:** Run `docker compose up -d` (starts `postgres:16-alpine` on `127.0.0.1:5432` and provisions both `stayfinder_demo` and `stayfinder_test` via `scripts/docker-init-db.sql`), then apply migrations `000`–`011` with `python3 Backend/scripts/migrate-database.py` and load `scripts/dev-seed.sql`. See [DEMO.md Section 1](DEMO.md#1-chuẩn-bị-môi-trường-demo-thủ-công-4-terminal) for exact commands.
2. **Start OTA MockServers (`:8091`, `:8092`) & Backend (`:8080`):** Start `MockServers` (`booking` and `agoda`), copy `Backend/.env.example` to `Backend/.env` (note: if targeting Supabase Supavisor Transaction Pooler `:6543`, always keep `&prepareThreshold=0` on the JDBC URL), and run `./mvnw spring-boot:run` in `Backend/`. Verify `curl --fail http://127.0.0.1:8080/actuator/health`.
3. **Start Local SePay Simulator (`:49518`, optional) & Frontend (`:8081`):** Copy `Frontend/.env.example` to `Frontend/.env` with `EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8080`, `EXPO_PUBLIC_PRICE_API_BASE_URL=http://127.0.0.1:8080`, and `EXPO_PUBLIC_SEPAY_SIMULATOR_URL=http://127.0.0.1:49518`, then start Expo (`npm ci && npm run web -- --host localhost --port 8081`).

## Codebase and verification

| Path | Responsibility | Verification commands |
| --- | --- | --- |
| [Frontend/](Frontend/) | Expo SDK 58 Router (`39` static routes), React Native UI, `expo-secure-store`/`localStorage` auth, ISO/IEC 18004 SVG VietQR, modular Admin Finance & Moderation UI | `npm run typecheck` (`0` errors), `npm test` (`83/83` tests), `npx expo export --platform web --max-workers 1` |
| [Backend/](Backend/) | Java 21 / Spring Boot API (`84` OpenAPI paths, `97` operations), `000`–`011` SQL migrations (`12/12` SHA-256 verified), GiST overlap protection, SePay HMAC + anomaly/refund ledger | `./mvnw test`, `bash scripts/test-database.sh` (`333` unit + PG16 integration & race tests), `python3 scripts/test-migrations.py` (`11/11`) |
| [MockServers/](MockServers/) | Standalone Spring Boot Booking.com (`:8091`) and Agoda (`:8092`) deterministic SHA-256 Sandbox quote providers | `./mvnw test` (`22/22` tests) |

[OpenAPI contract (`84` paths / `97` ops)](Backend/docs/openapi.yaml) · [Backend operations](Backend/docs/OPERATIONS.md) · [Backend audit](Backend/BACKEND_AUDIT.md) · [Frontend audit](Frontend/FRONTEND_AUDIT.md) · [MIT license](LICENSE)

## Mock price providers

`bash dev.sh` launches both mock OTA servers automatically as non-fatal auxiliary services. When running Backend manually on `:8080`, start Booking.com (`:8091`) and Agoda (`:8092`) in separate terminals:

```bash
cd MockServers
./mvnw -pl booking spring-boot:run
./mvnw -pl agoda spring-boot:run
```

> On Windows PowerShell, use `.\mvnw.cmd -pl booking spring-boot:run` and `.\mvnw.cmd -pl agoda spring-boot:run`.

See [MockServers/README.md](MockServers/README.md) for the `POST /api/v1/quotes` contract, deterministic SHA-256 pricing rules, and example payload.

## Manual frontend verification

<details>
<summary>Open the offline VND demo checklist</summary>

1. Open a Home card and confirm its name, image, and VND price match the detail screen. Save it and check Wishlist; remove it and use Undo. An unknown property ID must show an unavailable state.
2. In Search, change destination, future dates, guests, rooms, and filters. Cancel must discard unapplied changes; Apply must update results. Past dates cannot be selected. Check a date range crossing a month/year and room capacity limits.
3. Find **Villa Azure Retreat**, open **So sánh giá**, verify the `"Dữ liệu mô phỏng (Sandbox OTA)"` badge and numerical `"Giá tốt nhất"` highlight, and continue with StayFinder. Choose **Premium Suite** (`1.800.000 ₫/đêm`). For three nights and one room, the room subtotal must be `5.400.000 ₫` and the total with demo fees (`250.000 ₫`) must be `5.650.000 ₫`.
4. Enter test guest details. In checkout, redeem `2.500` points (`250.000 ₫` discount): the total must become `5.400.000 ₫`. Confirm the demo booking. Confirmation and My Bookings must show the same room, dates, guests, and VND amount, and the reward balance must decrease only once.
5. Cancel the new reservation and verify it moves to Cancelled (with red cancelled status in confirmation view). Open a completed stay, submit a rating/comment, then reopen the property detail and booking review to verify both were retained.
6. Check `320×568` and `390×844` viewports, large text, keyboard overlap, `>= 44dp` touch targets, and OS reduced motion. Sheets must close cleanly without stacking duplicate modal portals.
7. For four guests in one room at **Villa Azure Retreat**, Search and room selection must match **Premium Suite** (`1.800.000 ₫/đêm`) rather than **Deluxe Ocean View** (`1.000.000 ₫/đêm`, max 3 guests). The Pool filter must include **Desert Oasis Resort** across Vietnamese/English amenity labels.
8. Claim **Free Breakfast** in Rewards (`5.000` points), leave for Profile, and reopen Rewards: both the debit and ledger entry must persist. Reload `/room/select?id=villa-azure` directly to verify clean hydration without an unavailable-state flash.

</details>
