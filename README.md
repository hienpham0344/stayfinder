# StayFinder

StayFinder is an accommodation booking app with a mobile guest experience and separate workspaces for property partners and administrators. Guests discover recommendations, sort and filter stays, compare direct StayFinder rates against OTA quotes, apply partner promotions and reward vouchers, and pay through SePay sandbox while the backend holds the room. Partners manage properties, room rates, promo codes, bookings, and review replies. Admins approve partner applications and listings, moderate reviews, and inspect platform-wide bookings and payments.

[Quick start](#quick-start) · [How a booking works](#how-a-booking-works) · [Guest experience](#guest-experience) · [Partner workspace](#partner-workspace) · [Admin workspace](#admin-workspace) · [Full sandbox setup](#run-all-three-roles)

## Try a booking

In the web demo, open **Search → Villa Azure Retreat → So sánh giá**. For **Deluxe Ocean View**, switch between **Cả hai có giá** and **Agoda chưa trả giá** to compare mock Booking.com and Agoda totals in VND for your selected dates. To book in the USD demo, choose **Tiếp tục đặt với StayFinder**. Keep the three-night stay, select **Premium Suite** at **$450/night**, and enter sample guest details. The room subtotal is **$1,350**. With demo fees, the total is **$1,485**. Redeem **2,500 points** at checkout and the total drops to **$1,460**. Confirm the booking and open **My Bookings** to find the same room, dates, and total. [See the reservation in My Bookings](assets/readme/upcoming-booking.webp).

| Choose a room | Review the price | Get confirmation |
| :---: | :---: | :---: |
| [<img src="assets/readme/premium-suite.webp" width="250" alt="Premium Suite selected at $450 per night for three nights">](assets/readme/premium-suite.webp) | [<img src="assets/readme/checkout.webp" width="250" alt="Demo checkout showing the room subtotal, fees, reward discount, and $1,460 total">](assets/readme/checkout.webp) | [<img src="assets/readme/confirmation.webp" width="250" alt="Demo confirmation with the selected suite, stay dates, and $1,460 total">](assets/readme/confirmation.webp) |

*These screenshots come from one booking in the USD web demo. Checkout is simulated, and the booking is saved for the current browser session.*

## Quick start

To start the complete local stack on this machine, run from the repository root:

```bash
bash dev.sh
```

The launcher starts **6 local processes** with live Backend price comparison (`STAYFINDER`, `Booking.com`, `Agoda`), seeds **River Hotel · Demo** and **Azure Villa · Demo** (six rooms total) plus three ready-to-use role accounts via `scripts/dev-seed.sql`, and opens [the app](http://127.0.0.1:49519):

| Process | Address / Port | Purpose |
| --- | --- | --- |
| `PostgreSQL` | `127.0.0.1:49516` | Isolated `stayfinder_demo` database under `.local/stayfinder` with migrations and `scripts/dev-seed.sql` |
| `StayFinder API` | `http://127.0.0.1:49517` | Spring Boot REST API for catalog, live price comparison, room holds, promotions, rewards, and SePay webhooks |
| `Booking.com Mock` | `http://127.0.0.1:8091` | Local Spring Boot OTA quote simulator (`MockServers/booking`) |
| `Agoda Mock` | `http://127.0.0.1:8092` | Local Spring Boot OTA quote simulator (`MockServers/agoda`) |
| `SePay Sandbox Simulator + Relay` | `http://127.0.0.1:49518` | Local SePay sandbox payment simulator paired with the official SePay CLI signed-webhook relay |
| `Expo Web` | `http://127.0.0.1:49519` | Web interface for `CUSTOMER`, `PARTNER`, and `ADMIN` connected to `http://127.0.0.1:49517` |

On the first run, approve the official SePay CLI device login with your SePay account and enable Test Mode for your company. The launcher prepares a sandbox bank account and signed webhook and starts the CLI relay to the local backend. [SePay sandbox requirements](https://developer.sepay.vn/en/agents/cli/bat-dau-nhanh)

### Seeded demo accounts (`scripts/dev-seed.sql`)

| Role | Email | Password | Pre-seeded data & workflows |
| --- | --- | --- | --- |
| `CUSTOMER` | `customer.demo@stayfinder.local` | `StayFinder@2026` | Includes 1 `COMPLETED` booking (`2,000,000 VND`) at **River Hotel · Demo** so post-stay rating/review can be tested immediately without waiting past `12:00` noon on check-out day. |
| `PARTNER` | `partner.demo@stayfinder.local` | `StayFinder@2026` | Manages **River Hotel · Demo** and **Azure Villa · Demo** (6 rooms), active promo code **`RIVER15`** (`15%` off orders from `500,000 VND` at **River Hotel · Demo**), bookings, and customer review replies. |
| `ADMIN` | `admin.demo@stayfinder.local` | `StayFinder@2026` | Approves partner applications and pending listings, moderates reviews, inspects platform analytics, and audits orders/payments in the **Đơn đặt & Thanh toán** (`/admin/bookings`) tab. |

Sign in as `customer.demo@stayfinder.local` (or register a new account), pick future dates, compare live `STAYFINDER` vs `Booking.com` and `Agoda` quotes, apply **`RIVER15`** on **River Hotel · Demo**, and create a SePay payment code. From Checkout, click **"Mở trang mô phỏng SePay Sandbox (:49518)"** (or open [the sandbox payment page](http://127.0.0.1:49518)) and submit the test payment for that booking. The page creates the transaction through the official SePay CLI, SePay delivers its signed webhook through the local relay, and the app updates the reservation to `CONFIRMED`. [Sandbox runbook](Backend/docs/OPERATIONS.md#verified-sepay-sandbox-delivery) · [Vietnamese UIT defense guide](DEMO.md)

Use `Ctrl+C` to stop all 6 processes. Accounts, bookings, and the CLI session persist in the ignored `.local/stayfinder` directory. `bash dev.sh --check` checks prerequisites (`Java 21`, `PostgreSQL`, `Node`, `Maven`, `Expo`, `SePay CLI`). `bash dev.sh --no-open` starts the services without opening a browser window. SePay sandbox requires an internet connection.

### Frontend demo

Install Node.js 22 LTS (22.13+) and run these commands from the repository root.

```bash
cd Frontend
npm ci
npm run web -- --host localhost --port 8081
```

Open [localhost:8081](http://localhost:8081) with `EXPO_PUBLIC_API_BASE_URL` unset. You can browse the catalog, save stays, and complete a simulated booking without a database or account. Reloading clears the demo session.

### Connect a price server

Set the following public origins in `Frontend/.env.local` (or environment variables) and restart Expo. Re-export static web builds after changing either value.

| Configuration | Catalog | Room price comparison |
| --- | --- | --- |
| Both URLs empty | Demo catalog | Offline client mock with **Cả hai có giá** and **Agoda chưa trả giá** controls |
| Only `EXPO_PUBLIC_PRICE_API_BASE_URL` set | Demo catalog | Standalone price server (`/api/rooms/{roomId}/offers`), using the built-in client fixture room ID (`7bc99018-65e4-4b22-aad6-ca067f209749` in `Frontend/services/roomPriceComparison.ts`) for Villa Azure's Deluxe Ocean View |
| `EXPO_PUBLIC_API_BASE_URL` set and `EXPO_PUBLIC_PRICE_API_BASE_URL` empty or set to the same Backend URL | Spring Boot | Live Backend price comparison (`/api/accommodations/{accommodationId}/price-comparison`) aggregating `STAYFINDER` with parallel `Booking.com` (`:8091`) and `Agoda` (`:8092`) quotes |
| Spring URL and `EXPO_PUBLIC_PRICE_API_BASE_URL=mock` | Spring Boot | Offline client-side Booking.com and Agoda simulation for the selected Spring room and dates |
| Both set to distinct HTTP(S) origins | Spring Boot | Custom price server origin queried with the Spring accommodation and room UUIDs |

```dotenv
EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8080
EXPO_PUBLIC_PRICE_API_BASE_URL=http://127.0.0.1:8080
```

With live Backend price comparison enabled and [MockServers](#mock-price-providers) running on `:8091` and `:8092`, open an available room and select **So sánh giá** to compare the direct `STAYFINDER` rate against `Booking.com` and `Agoda` (`rooms = 1`). Individual provider timeouts or errors are surfaced cleanly alongside a **"Thử lại"** retry action. For offline UI testing without `MockServers`, set `EXPO_PUBLIC_PRICE_API_BASE_URL=mock` to toggle between **Cả hai có giá** and **Agoda chưa trả giá** locally.

Enter each server origin without `/api`. On web, each server must allow your Expo origin through CORS. On a phone, use the computer's LAN address (`http://10.0.2.2:8080` on the Android emulator). [Backend room price comparison OpenAPI contract (`/api/accommodations/{accommodationId}/price-comparison`)](Backend/contracts/room-price-comparison.openapi.yaml)

With `EXPO_PUBLIC_API_BASE_URL` set, sign in to save stays, edit your profile, redeem promotions and reward vouchers, and view your bookings. You can resume a pending booking from the bookings tab, jump to the SePay sandbox simulator (`http://127.0.0.1:49518`) from checkout, and see confirmation as soon as Spring records the signed SePay webhook.

Run `npm run preview` for a production web build served locally at [localhost:8082](http://localhost:8082). For a phone, run `npm start` and scan the QR code with a compatible Expo Go version. For a configured emulator or simulator, use `npm run android` or `npm run ios`.

## How a booking works

The full flow below runs with PostgreSQL and SePay sandbox. It starts before a guest sees the property and ends after checkout.

| Step | What someone does | What StayFinder does |
| --- | --- | --- |
| 1. Approve a partner | A signed-in customer submits a partner application. An admin reviews the application in the moderation queue. | Approval grants the `PARTNER` role. The applicant signs in again to open their workspace. |
| 2. Publish a property | The partner creates a listing, adds an available room, sets the nightly rate and capacity, and optionally creates a promo code. The admin approves the listing. | An approved listing becomes `ACTIVE` and can appear in the public catalog. Adding or editing a room sends the listing back for review. |
| 3. Find & compare a room | The guest browses **"Gợi ý dành cho bạn"** on Home or searches with dates, guest count, price filters, and server-side sorting, then opens **So sánh giá**. | Search returns the lowest rate among matching available rooms. Live price comparison checks single-room (`rooms=1`) StayFinder availability and queries Booking.com and Agoda in parallel. |
| 4. Hold the reservation | The guest selects one room, optionally applies a partner promo code (such as `RIVER15`) and/or reward voucher, and continues to checkout. | The API rechecks availability inside a database transaction, calculates the discounted VND total, and records the booking as `PENDING` (15-minute default hold). |
| 5. Confirm payment | Checkout shows the SePay payment code, receiving account, amount, and a shortcut to the local SePay Sandbox (`:49518`). The guest completes the sandbox transfer. | A valid signed webhook with the matching code and amount changes the payment to `SUCCESS` and the booking to `CONFIRMED`. Guest, Partner, and Admin **Đơn đặt & Thanh toán** views reflect the confirmed payment. |
| 6. Complete & review the stay | After completion (or immediately via `customer.demo@stayfinder.local`'s seeded completed booking), the guest rates and reviews the stay from My Bookings. | The scheduler completes eligible paid bookings after `12:00` (`Asia/Ho_Chi_Minh`) on check-out day and awards loyalty points once. Partners can post replies, and admins can moderate public reviews. |

### What happens between checkout and confirmation

While payment is pending and the hold is active, checkout checks the booking status every five seconds.

```mermaid
sequenceDiagram
    actor Guest
    participant App as StayFinder app
    participant API as Spring Boot API
    participant DB as PostgreSQL
    participant Pay as SePay sandbox

    Guest->>App: Select a room and continue to checkout
    App->>API: POST /api/bookings
    API->>DB: Lock the room and recheck dates and capacity
    DB-->>API: Store booking, quoted price, and hold expiry
    API-->>App: PENDING booking with total in VND
    App->>API: POST /api/bookings/{bookingId}/payments
    API-->>App: Payment code and transfer instructions
    Guest->>Pay: Complete sandbox transfer
    Pay->>API: POST /api/payments/webhook/sepay
    alt Matching payment and booking still held
        API->>DB: Save payment once and confirm booking
        App->>API: GET /api/bookings/{id}
        API-->>App: CONFIRMED
    else Signed transfer has wrong amount or the hold expired
        API->>DB: Record transfer for reconciliation
        App->>API: GET /api/bookings/{id}
        API-->>App: Current booking status
    end
```

| Scenario | Expected result |
| --- | --- |
| Two guests try to reserve the same physical room for overlapping dates | One request holds the room. The competing request gets `409 Conflict`. |
| The hold expires before payment | The expired hold stops blocking availability. The scheduler marks the unpaid booking `CANCELLED`. |
| SePay delivers the same provider transaction again | The transaction is processed once. The booking and payment are not duplicated. |
| A booking uses a partner promo code and/or reward voucher | Partner percentage promos (e.g. `RIVER15`) validate minimum spend and usage limits; vouchers are reserved for the hold, consumed on payment, and released on cancellation or expiry. |

[Demo walkthrough and test scenarios](DEMO.md#3-kịch-bản-trình-diễn-và-bằng-chứng) · [Three-role QA and stacked discounts](Backend/docs/evidence/three-role-qa.md) · [Booking, payment, and rewards rules](Backend/docs/OPERATIONS.md#bookingpaymentrewards-rules) · [Recorded SePay sandbox outcomes](Backend/docs/evidence/sepay-sandbox-e2e.json)

## Guest experience

**Home → Search → Property → Compare Prices → Room selection → Guest details → Checkout → Confirmation → My Bookings**

Home highlights personalized recommendations under **"Gợi ý dành cho bạn"**, while Search combines destination, date, guest capacity, price, category, and amenity filters with live sorting (**Mới nhất**, **Giá thấp → cao**, **Giá cao → thấp**, **Tên A → Z**). In the USD demo, **Deluxe Ocean View** fits up to three guests; searching Villa Azure Retreat for four guests in one room updates the displayed rate to the **$450 Premium Suite**. In live API mode, **So sánh giá** compares `STAYFINDER` against `Booking.com` and `Agoda` with a **"Thử lại"** retry action, Checkout links straight to SePay Sandbox (`http://127.0.0.1:49518`), and guests can save properties to their wishlist and review completed stays.

| Discover stays | Filter results | Inspect the property |
| :---: | :---: | :---: |
| [<img src="assets/readme/home.png" width="250" alt="Home with destination search and featured stays">](assets/readme/home.png) | [<img src="assets/readme/search.png" width="250" alt="Search results with accommodation rates and filters">](assets/readme/search.png) | [<img src="assets/readme/room.png" width="250" alt="Villa Azure Retreat with amenities and booking action">](assets/readme/room.png) |

| Compare demo rates | Compare room types | Enter guest details |
| :---: | :---: | :---: |
| [<img src="assets/readme/compare-prices.webp" width="250" alt="Demo price comparison sheet before room selection">](assets/readme/compare-prices.webp) | [<img src="assets/readme/room-selection.png" width="250" alt="Room selection showing the Deluxe Ocean View and Premium Suite">](assets/readme/room-selection.png) | [<img src="assets/readme/guest-info.webp" width="250" alt="Guest information form with selected property, room, and stay dates">](assets/readme/guest-info.webp) |

| Track an upcoming stay | Review a completed stay |
| :---: | :---: |
| [<img src="assets/readme/upcoming-booking.webp" width="250" alt="The new Premium Suite reservation in My Bookings with its $1,460 total">](assets/readme/upcoming-booking.webp) | [<img src="assets/readme/bookings.png" width="250" alt="My Bookings showing a completed stay and Write a Review action">](assets/readme/bookings.png) |

## Partner workspace

**Apply for access → Add a property → Set room rates and promotions → Track bookings and reply to reviews**

Partners sign in at `/auth/demo?mode=login` (for example with `partner.demo@stayfinder.local` / `StayFinder@2026`) and land in `/partner`. **Chỗ nghỉ của tôi** (`/partner/properties`) tracks active listings and properties awaiting moderation. **Phòng và bảng giá** (`/partner/rooms`) controls room rates, capacity, and availability. **Mã khuyến mãi** (`/partner/promotions`) manages property promo codes such as `RIVER15` (`15%` off orders from `500,000 VND`). **Đơn đặt phòng** (`/partner/bookings`) and **Đánh giá từ khách** (`/partner/reviews`) let partners monitor reservations, revenue, and post official replies to guest reviews.

| Properties and approval status | Rooms and nightly rates |
| :---: | :---: |
| [<img src="assets/readme/partner-properties.webp" width="480" alt="Partner property list with active and pending listings">](assets/readme/partner-properties.webp) | [<img src="assets/readme/partner-rooms.webp" width="480" alt="Partner room prices, capacity, and availability controls">](assets/readme/partner-rooms.webp) |

| Order details | Booking and revenue overview |
| :---: | :---: |
| [<img src="assets/readme/partner-bookings.webp" width="480" alt="Partner booking with room, stay dates, total, and status">](assets/readme/partner-bookings.webp) | [<img src="assets/readme/partner-overview.webp" width="480" alt="Partner overview with booking counts and received revenue">](assets/readme/partner-overview.webp) |

## Admin workspace

**Review an application → Approve a property → Audit bookings & payments → Manage accounts and moderate reviews**

Admins sign in (for example with `admin.demo@stayfinder.local` / `StayFinder@2026`) and land in `/admin`. **Tổng quan** (`/admin`) displays platform-wide booking counts and received revenue. **Đơn đặt & Thanh toán** (`/admin/bookings`) provides a dedicated ledger of reservations, payment statuses, and reconciliation records across properties. **Hàng đợi kiểm duyệt** (`/admin/moderation`) separates partner applications, pending properties, and guest reviews into dedicated moderation tabs, while **Người dùng và đối tác** (`/admin/users`) manages account roles and access.

| Partner applications | Properties awaiting approval |
| :---: | :---: |
| [<img src="assets/readme/admin-applications.webp" width="480" alt="Admin queue showing a pending partner application">](assets/readme/admin-applications.webp) | [<img src="assets/readme/admin-properties.webp" width="480" alt="Admin queue showing a property awaiting moderation">](assets/readme/admin-properties.webp) |

| Users and roles | Guest review moderation |
| :---: | :---: |
| [<img src="assets/readme/admin-users.webp" width="480" alt="Admin user list with account roles and status">](assets/readme/admin-users.webp) | [<img src="assets/readme/admin-reviews.webp" width="480" alt="Admin review queue with a sample guest review">](assets/readme/admin-reviews.webp) |

[<img src="assets/readme/admin-overview.webp" width="720" alt="Admin overview with system-wide booking totals and received revenue">](assets/readme/admin-overview.webp)

*Partner and Admin screenshots show the desktop web interface populated with synthetic API responses. Select any screenshot to open it at full resolution.*

## Run all three roles

| | Web demo | API mode |
| --- | --- | --- |
| Data | Sample catalog and browser-session state | PostgreSQL-backed accounts, listings, bookings, promotions, reviews, and rewards |
| Screens | Guest journey, with simulated sign-in and checkout | Guest journey plus Partner (`/partner`) and Admin (`/admin`) workspaces |
| Payment | Simulated USD checkout | Single-room VND bookings with SePay sandbox |

For instant grading with pre-seeded `CUSTOMER`, `PARTNER`, and `ADMIN` accounts plus live MockServers and SePay relay, run `bash dev.sh` as shown in [Quick start](#quick-start). To set up every component manually from an empty database instead:

1. Install **Java 21** and **PostgreSQL 16+**. Follow [database setup in the demo guide](DEMO.md#1-chuẩn-bị-môi-trường-demo) to create and seed an empty disposable `stayfinder_demo` database with `Backend/scripts/setup-demo-database.sh`. For an existing schema, follow the [migration guide](Backend/docs/OPERATIONS.md#schema-migration).
2. Start the [mock price providers](#mock-price-providers) on `:8091` and `:8092`. In `Backend/`, copy `.env.example` to `.env`, configure PostgreSQL, JWT, CORS, and SePay sandbox, then run `./mvnw spring-boot:run` (or `.\mvnw.cmd spring-boot:run` on Windows PowerShell). Check the local API with `curl --fail http://127.0.0.1:8080/actuator/health`.
3. In `Frontend/`, copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8080` and `EXPO_PUBLIC_PRICE_API_BASE_URL=http://127.0.0.1:8080` (or `mock` for offline client-only OTA simulation). Restart Expo. Use `http://10.0.2.2:8080` on the Android emulator or the host's LAN address on a physical device, and include the web frontend's exact origin in `CORS_ALLOWED_ORIGINS`.
4. Register separate customer, partner applicant, and admin accounts, then follow the [manual empty-DB role bootstrap instructions](DEMO.md#2-chuẩn-bị-ba-vai-trò-và-dữ-liệu) to promote the first admin and approve the partner applicant. Follow the [SePay sandbox relay instructions](Backend/docs/OPERATIONS.md#verified-sepay-sandbox-delivery) for signed webhook delivery.

## Codebase and verification

The Expo app communicates with the Spring Boot REST API. The API enforces RBAC and property ownership, aggregates live OTA quotes from `MockServers`, computes VND booking amounts with partner promo and reward discounts, and uses PostgreSQL locks and transactions to manage room holds. Each booking stores commercial snapshots of the accommodation and room so later listing edits leave historical reservations intact. `.gitattributes` enforces LF line endings across scripts, SQL migrations, and `mvnw` wrappers so migration SHA-256 checksums and shell scripts work reliably across Linux, macOS, and Windows.

| Path | Responsibility | Checks |
| --- | --- | --- |
| [Frontend/](Frontend/) | Expo Router screens, React Native components, TypeScript session state and API client | `npm run typecheck`, `npm test`, `npm run preview` |
| [Backend/](Backend/) | Spring Boot REST API, RBAC, price aggregation, booking transactions, PostgreSQL persistence and SePay integration | `./mvnw test` (`.\mvnw.cmd test` on Windows PowerShell), `bash scripts/test-database.sh` for isolated PostgreSQL tests |
| [MockServers/](MockServers/) | Standalone Spring Boot Booking.com (`:8091`) and Agoda (`:8092`) mock quote providers | `./mvnw test` (`.\mvnw.cmd test` on Windows PowerShell) |

[OpenAPI contract](Backend/docs/openapi.yaml) · [Backend operations](Backend/docs/OPERATIONS.md) · [Frontend audit](Frontend/FRONTEND_AUDIT.md) · [MIT license](LICENSE)

## Mock price providers

`bash dev.sh` launches both mock OTA servers automatically. When running the Backend manually, start Booking.com and Agoda in separate terminals before using live price comparison:

```bash
cd MockServers
./mvnw -pl booking spring-boot:run
./mvnw -pl agoda spring-boot:run
```

> On Windows PowerShell, use `.\mvnw.cmd -pl booking spring-boot:run` and `.\mvnw.cmd -pl agoda spring-boot:run`.

Booking listens on port `8091` and Agoda on `8092`. Backend defaults to `http://localhost:8091` and `http://localhost:8092`; override them with `BOOKING_API_BASE_URL` (or `BOOKING_MOCK_BASE_URL`) and `AGODA_API_BASE_URL` (or `AGODA_MOCK_BASE_URL`) in `Backend/.env`. See [MockServers/README.md](MockServers/README.md) for the `POST /api/v1/quotes` contract, date validation rules, and example payload.

## Manual frontend verification

<details>
<summary>Open the demo checklist</summary>

1. Open a Home card and confirm its name, image and price match the detail screen. Save it and check Wishlist; remove it and use Undo. An unknown property ID must show an unavailable state.
2. In Search, change destination, future dates, guests, rooms and filters. Cancel must discard unapplied changes; Apply must update results. Past dates cannot be selected. Check a date range crossing a month/year and room capacity limits.
3. Find Villa Azure Retreat, open Compare Prices and select StayFinder. Choose Premium Suite ($450 per night). For three nights and one room, the room subtotal must be $1,350 and the total with demo fees $1,485.
4. Enter test guest details. In checkout, redeem 2,500 points: the total must become $1,460. Confirm the demo booking. Confirmation and My Bookings must show the same room, dates, guests and amount. The reward balance must decrease only once.
5. Cancel the new reservation and verify it moves to Cancelled. Open the seeded completed stay, submit a rating/comment, then reopen the review to verify both were retained.
6. Check 320×568 and 390×844 viewports, large text, keyboard overlap and OS reduced motion. Buttons/hearts should respond without looping entrance animations; sheets should close smoothly and remain scrollable on small screens. Native Android/iOS and release performance still require device verification.
7. In Profile, open Settings → Change password, cancel, then open Report an Issue → Choose category and return to the report. Only one modal portal should remain active. In Search, switch between criteria, dates and guests: the outgoing sheet should finish closing before content/height changes, and Cancel should restore the previous draft. On web, sheets, buttons and hearts use CSS transform/opacity transitions; native motion uses the native Animated driver.
8. Open Home search, cancel, return Home and open it again: the sheet must reopen. Search for `Villa Azure` using the free-text destination action. Change dates/guest counts and cancel within each picker: the prior values must return. For four guests in one room, Villa Azure must display the $450 suite rate; a $350 maximum must exclude it. The Pool filter must include Desert Oasis Resort despite its Vietnamese amenity label.
9. Set the minimum search rate above $299 and below $450. Open Villa Azure: detail, Compare Prices and room selection must retain Premium Suite at $450. External providers must show no quote for this room rather than a cheaper quote for a different room.
10. Claim Free Breakfast in Rewards, leave for Profile and reopen the wallet. Both the 5,000-point debit and its history must remain. Repeated transaction IDs and insufficient balances are covered by the regression suite.
11. Repeat Profile → Rewards → Home three times. There must still be one Home instance and one tab navigator; existing SVG gradients must have unique IDs. The hero image must fill its frame, drift while visible and pause offscreen. Scroll to reveal cards, then return to a tab: content must finish fully visible. Select Hotel and See all: Search must retain the selected category.
12. At 320×568 and 390×844, check input outlines, keyboard focus, the Back button over a bright photo, Rewards' Earn More action, and Upcoming/Completed/Cancelled booking cards. Buttons must stay distinguishable without dimming whole cards. Reload `/room/select?id=villa-azure`: rooms must load without a hydration error or an unavailable-state flash.

</details>
