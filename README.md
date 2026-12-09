# StayFinder

StayFinder is an accommodation booking app with a mobile guest experience and separate workspaces for property partners and administrators. Guests search by where they want to stay, their travel dates, and how many people are going. Partners manage the rooms guests can book. Admins approve what goes into the public catalog. At checkout, the backend holds the room while it waits for payment confirmation from SePay.

[Quick start](#quick-start) · [How a booking works](#how-a-booking-works) · [Guest experience](#guest-experience) · [Partner workspace](#partner-workspace) · [Admin workspace](#admin-workspace) · [Full sandbox setup](#run-all-three-roles)

## Try a booking

In the web demo, open **Search → Villa Azure Retreat → So sánh giá**. For **Deluxe Ocean View**, switch between **Cả hai có giá** and **Agoda chưa trả giá** to compare mock Booking.com and Agoda totals in VND for your selected dates. To book in the USD demo, choose **Tiếp tục đặt với StayFinder**. Keep the three-night stay, select **Premium Suite** at **$450/night**, and enter sample guest details. The room subtotal is **$1,350**. With demo fees, the total is **$1,485**. Redeem **2,500 points** at checkout and the total drops to **$1,460**. Confirm the booking and open **My Bookings** to find the same room, dates, and total. [See the reservation in My Bookings](assets/readme/upcoming-booking.webp).

| Choose a room | Review the price | Get confirmation |
| :---: | :---: | :---: |
| [<img src="assets/readme/premium-suite.webp" width="250" alt="Premium Suite selected at $450 per night for three nights">](assets/readme/premium-suite.webp) | [<img src="assets/readme/checkout.webp" width="250" alt="Demo checkout showing the room subtotal, fees, reward discount, and $1,460 total">](assets/readme/checkout.webp) | [<img src="assets/readme/confirmation.webp" width="250" alt="Demo confirmation with the selected suite, stay dates, and $1,460 total">](assets/readme/confirmation.webp) |

*These screenshots come from one booking in the USD web demo. Checkout is simulated, and the booking is saved for the current browser session.*

## Quick start

To start the local full-stack setup on this machine, run from the repository root.

```bash
bash dev.sh
```

The launcher starts an isolated PostgreSQL database, Spring Boot and Expo web, seeds **River Hotel · Demo** and **Azure Villa · Demo** with six rooms, and opens [the app](http://127.0.0.1:49519). Booking.com and Agoda use local mock prices. On the first run, approve the official SePay CLI device login with your SePay account and enable Test Mode for your company. The launcher prepares a sandbox bank account and signed webhook and starts the CLI relay to the local backend. [SePay sandbox requirements](https://developer.sepay.vn/en/agents/cli/bat-dau-nhanh)

Register a customer account, select future dates and book a room. After creating the SePay payment code, open [the sandbox payment page](http://127.0.0.1:49518) and submit the test payment for that booking. The page creates the transaction through the official SePay CLI. SePay delivers its signed webhook through the local relay and the app displays the resulting confirmation. [Sandbox runbook](Backend/docs/OPERATIONS.md#verified-sepay-sandbox-delivery)

Use Ctrl+C to stop the services. Accounts, bookings and the CLI session persist in the ignored `.local/stayfinder` directory. `bash dev.sh --check` checks prerequisites. `bash dev.sh --no-open` starts the services without opening the app browser. The launcher uses Node dependencies already installed in `Frontend/node_modules`, Java 21, PostgreSQL 16 and SePay CLI available on this machine or in the repository's verification runtime cache. SePay sandbox needs an internet connection.

### Frontend demo

Install Node.js 22 LTS (22.13+) and run these commands from the repository root.

```bash
cd Frontend
npm ci
npm run web -- --host localhost --port 8081
```

Open [localhost:8081](http://localhost:8081) with `EXPO_PUBLIC_API_BASE_URL` unset. You can browse the catalog, save stays, and complete a simulated booking without a database or account. Reloading clears the demo session.

### Connect a price server

Set the following public origins in `Frontend/.env.local` and restart Expo. Re-export static web builds after changing either value.

| Configuration | Catalog | Room price comparison |
| --- | --- | --- |
| Both URLs empty | Demo catalog | Local mock with both-price and Agoda-timeout controls |
| Only `EXPO_PUBLIC_PRICE_API_BASE_URL` set | Demo catalog | Your price server, using the contract fixture room ID for Villa Azure’s Deluxe Ocean View |
| Only `EXPO_PUBLIC_API_BASE_URL` set | Spring Boot | The same origin, which must serve or proxy the offers endpoint |
| Spring URL and `EXPO_PUBLIC_PRICE_API_BASE_URL=mock` | Spring Boot | Local Booking.com and Agoda samples for the selected Spring room and dates |
| Both set to HTTP(S) origins | Spring Boot | The separate price server, using the actual room UUID from Spring Boot |

```dotenv
EXPO_PUBLIC_API_BASE_URL=http://localhost:8080
EXPO_PUBLIC_PRICE_API_BASE_URL=mock
```

With `mock`, open an available room and select **So sánh giá**. Switch between **Cả hai có giá** and **Agoda chưa trả giá**. Select **Tiếp tục đặt với StayFinder** to book at the StayFinder price. When the price server is ready, replace `mock` with its origin (for example `http://localhost:8090`) and restart Expo.

Enter each server origin without `/api`. On web, each server must allow your Expo origin through CORS. On a phone, use the computer’s LAN address. The price server receives a public GET with the room UUID, both dates, adult count, room count and currency. Its room mapping must use the same UUIDs as the catalog. The app displays individual provider timeouts and offers a retry when a request fails. [Price server contract and examples](Backend/contracts/room-price-comparison.openapi.yaml)

With `EXPO_PUBLIC_API_BASE_URL` set, sign in to save stays, edit your profile and view your bookings in the guest interface. You can resume a pending booking from the bookings tab. Checkout shows the transfer instructions and confirms the reservation when Spring records the SePay payment.

Run `npm run preview` for a production web build served locally at [localhost:8082](http://localhost:8082). For a phone, run `npm start` and scan the QR code with a compatible Expo Go version. For a configured emulator or simulator, use `npm run android` or `npm run ios`.

## How a booking works

The full flow below runs with PostgreSQL and SePay sandbox. It starts before a guest sees the property and ends after checkout.

| Step | What someone does | What StayFinder does |
| --- | --- | --- |
| 1. Approve a partner | A signed-in customer submits a partner application. An admin reviews the application in the moderation queue. | Approval grants the `PARTNER` role. The applicant signs in again to open their workspace. |
| 2. Publish a property | The partner creates a listing, adds an available room, and sets the nightly rate and capacity. The admin approves the listing. | An approved listing becomes `ACTIVE` and can appear in the public catalog. Adding or editing a room sends the listing back for review. |
| 3. Find an available room | The guest searches for a stay using a date range, guest count, and price filters. | Search returns the lowest rate among rooms that match the criteria. A cheaper room with insufficient capacity or unavailable dates is excluded from that price. |
| 4. Hold the reservation | The guest selects one room and continues to checkout. | The API checks availability again inside a database transaction, calculates the total in VND, and records the booking as `PENDING`. The default hold is 15 minutes. |
| 5. Confirm payment | Checkout shows the SePay payment code, receiving account, and amount. The guest completes the sandbox transfer. | A valid signed webhook with the matching code and amount changes the payment to `SUCCESS` and the booking to `CONFIRMED`. The guest sees confirmation and the partner can see the order in their workspace. |
| 6. Complete the stay | After the stay ends, the guest can review it from My Bookings. | The scheduler completes eligible paid bookings and awards loyalty points once. Public reviews can be moderated by an admin. |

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
| A booking uses a reward voucher | The voucher is reserved for the hold, consumed on successful payment, and released if the booking is cancelled or expires. |

[Demo walkthrough and test scenarios](DEMO.md#3-kịch-bản-trình-diễn-và-bằng-chứng) · [Three-role QA and stacked discounts](Backend/docs/evidence/three-role-qa.md) · [Booking, payment, and rewards rules](Backend/docs/OPERATIONS.md#bookingpaymentrewards-rules) · [Recorded SePay sandbox outcomes](Backend/docs/evidence/sepay-sandbox-e2e.json)

## Guest experience

**Home → Search → Property → Compare Prices → Room selection → Guest details → Checkout → Confirmation → My Bookings**

Search and property details help guests narrow their options before committing. For example, in the USD demo, **Deluxe Ocean View** fits up to three guests. Search Villa Azure Retreat for four guests in one room and the displayed rate changes to the **$450 Premium Suite**. Guests can also save a property to their wishlist and leave a review after a completed stay.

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

**Apply for access → Add a property → Set room rates and capacity → Track bookings**

Partners sign in at `/auth/demo?mode=login` and land in `/partner`. In **Properties**, they can see which listings are active or awaiting moderation. **Rooms and rates** controls what guests can reserve. **Bookings** shows the stay dates, selected room, and order total for the partner's properties. The overview shows their booking counts and received revenue.

| Properties and approval status | Rooms and nightly rates |
| :---: | :---: |
| [<img src="assets/readme/partner-properties.webp" width="480" alt="Partner property list with active and pending listings">](assets/readme/partner-properties.webp) | [<img src="assets/readme/partner-rooms.webp" width="480" alt="Partner room prices, capacity, and availability controls">](assets/readme/partner-rooms.webp) |

| Order details | Booking and revenue overview |
| :---: | :---: |
| [<img src="assets/readme/partner-bookings.webp" width="480" alt="Partner booking with room, stay dates, total, and status">](assets/readme/partner-bookings.webp) | [<img src="assets/readme/partner-overview.webp" width="480" alt="Partner overview with booking counts and received revenue">](assets/readme/partner-overview.webp) |

## Admin workspace

**Review an application → Approve a property → Manage accounts and moderate reviews**

Admins land in `/admin`. The moderation queue keeps partner applications, pending properties, and guest reviews in separate tabs. Admins can grant partner access, publish a property after review, and hide reviews when needed. Account management controls roles and access, while the overview displays booking counts and received revenue across the platform.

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
| Data | Sample catalog and browser-session state | PostgreSQL-backed accounts, listings, bookings, reviews, and rewards |
| Screens | Guest journey, with simulated sign-in and checkout | Guest journey plus Partner and Admin workspaces |
| Payment | Simulated USD checkout | Single-room VND bookings with SePay sandbox |

1. Install **Java 21** and **PostgreSQL 16+**. Follow [database setup in the demo guide](DEMO.md#1-chuẩn-bị-môi-trường-demo) to create and seed a disposable database. For an existing schema, follow the [migration guide](Backend/docs/OPERATIONS.md#schema-migration).
2. In `Backend/`, copy `.env.example` to `.env`, configure PostgreSQL, JWT, CORS, and SePay sandbox, then run `bash ./mvnw spring-boot:run`. Check the local API with `curl --fail http://127.0.0.1:8080/actuator/health`.
3. In `Frontend/`, copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_BASE_URL=http://localhost:8080`. Restart Expo. Use `10.0.2.2` on the Android emulator or the host's LAN address on a physical device. Add the web frontend's exact origin to `CORS_ALLOWED_ORIGINS`.
4. Create separate customer, partner applicant, and admin accounts. Follow the [role setup instructions](DEMO.md#2-chuẩn-bị-ba-vai-trò-và-dữ-liệu) to bootstrap the admin and approve the applicant. Use the [SePay sandbox relay instructions](Backend/docs/OPERATIONS.md#verified-sepay-sandbox-delivery) for the payment step.

## Codebase and verification

The Expo app sends requests to the Spring Boot REST API. The API enforces role and property ownership, computes booking amounts, and uses PostgreSQL transactions to manage room holds. A booking stores a snapshot of the purchased room and price so later property edits leave the reservation history intact. SePay supplies the payment event, and checkout reads the resulting booking status from the API.

| Path | Responsibility | Checks |
| --- | --- | --- |
| [Frontend/](Frontend/) | Expo Router screens, React Native components, TypeScript session state and API client | `npm run typecheck`, `npm test`, `npm run preview` |
| [Backend/](Backend/) | Spring Boot REST API, authorization, booking transactions, PostgreSQL persistence and SePay integration | `bash ./mvnw test`, `bash scripts/test-database.sh` for isolated PostgreSQL tests |

[OpenAPI contract](Backend/docs/openapi.yaml) · [Backend operations](Backend/docs/OPERATIONS.md) · [Frontend audit](Frontend/FRONTEND_AUDIT.md) · [MIT license](LICENSE)

## Mock price providers

Run Booking.com and Agoda in separate terminals before using live price comparison:

```powershell
cd MockServers
.\mvnw.cmd -pl booking spring-boot:run
.\mvnw.cmd -pl agoda spring-boot:run
```

Booking listens on port `8091` and Agoda on `8092`. Backend defaults to those addresses; override them with
`BOOKING_API_BASE_URL` and `AGODA_API_BASE_URL` in the local `Backend/.env`. See [MockServers/README.md](MockServers/README.md)
for the quote contract and example payload.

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
