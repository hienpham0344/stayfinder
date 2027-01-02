# Backend verification and operation

## Local prerequisites and test execution

Java 21, Maven Wrapper (`bash ./mvnw`), PostgreSQL 16+, and Python 3 (for the zero-dependency migration runner, OpenAPI generator, and benchmarks). Runtime caching uses Spring Cache + Caffeine per JVM instance.

Normal application startup reads `Backend/.env` (copied from `Backend/.env.example`) and validates both Hibernate entities (`ddl-auto=validate`) and the migration checksum ledger (`VERIFY_MIGRATIONS=true`). Surefire unit tests load `classpath:application-test.yaml` so they never touch `Backend/.env` or external databases.

```bash
cd Backend
bash ./mvnw test
```

For full PostgreSQL 16 integration and concurrency race verification (`333` tests across `61` test suites, `0` skipped), create a **disposable local database named `stayfinder_test`** (or run `docker compose up -d` from the repository root, which provisions both `stayfinder_demo` and `stayfinder_test` via `scripts/docker-init-db.sql`). Set `PGHOST=127.0.0.1`, `PGPORT` (e.g. `5432` or `55439`), `PGUSER`, and `PGPASSWORD`:

```bash
bash scripts/test-database.sh
```

`scripts/test-database.sh` enforces two fail-closed guards:
1. Refuses non-local `PGHOST` values unless `STAYFINDER_ALLOW_REMOTE_TEST_DB=true` is explicitly exported.
2. Unconditionally enforces database name `stayfinder_test` (rejecting any caller-supplied `STAYFINDER_TEST_DATABASE_URL` targeting `stayfinder_demo` or another database, and unsetting ambient `SPRING_DATASOURCE_URL` / `DATABASE_URL`).

It applies all **27 SQL migrations (`000`–`026`)** via `scripts/migrate-database.py`, verifies `VERIFY_MIGRATIONS=true` on startup, and runs `verify -Dstayfinder.integration=true`. Current recorded verification artifacts live under `docs/evidence/` (`tests.json`, `migrations.json`, `frontend.json`, `sepay-sandbox-e2e.json`, `three-role-qa.md`, `operations-optimized-summary.json`, `performance-operations-optimized.json`).

## Partner room availability

Apply 026 before transferring future stays during suspension. Review the affected bookings again if the impact key changes. Transfers preserve the agreed price. Cancellation creates a refund request for paid amounts and does not confirm payout.

Apply 025 for daily prices. Partner can set or clear an override for a date range or just Saturdays and Sundays. Use a specific range for holidays. Clearing restores the current base price. Writing a price leaves inventory unchanged.

Dated searches display the rounded nightly average. Use stayTotal for the exact pre-discount VND amount for one room. A reservation stores its agreed total. Changing dates or rooms uses the current calendar for the proposed stay and subtracts the previous subtotal. Reconfirm a changed quote before committing.

Apply 024 before starting the API. In the live Partner workspace, open Rooms and choose Lịch phòng. Select one to 62 nights starting today or later in Vietnam. The end date is the checkout date and remains available.

OPEN removes a calendar restriction only. Property approval, the room's general status and capacity still apply. BLOCKED and EXTERNAL both exclude overlapping bookings and room changes. RESERVED is computed from active reservations and holds. A range containing a reserved night rejects the entire edit with HTTP 409.

For a manual check, block one night on the only room in a property. Confirm the property disappears from a dated search and a stale checkout cannot reserve it. Open the night again, reserve it as a guest and retry the block as the owner.

## Notification and support checks

Apply 020–023 and set EXPO_PUBLIC_API_BASE_URL for the live client. The inbox stores delivery in the same PostgreSQL transaction as each event. A read timestamp records acknowledgement separately. Applicants without an account continue to use the existing intake status and mail process.

1. Confirm a two-room booking. Check guest and host inboxes, then try an unrelated account. Verify only the recipient can mark an item read.
2. Run the reminder worker twice before arrival. Expect one arrival notice per confirmed booking and local date. Cancelled units must be excluded.
3. Open support from the booking as each party. Each conversation is private to its requester and administrators. Add an evidence link, reply as admin and resolve. Confirm the requester can read the decision but cannot append after closure.
4. Report a property or review from its detail screen. Verify the target ID in the admin queue before acting through the existing moderation tools. Closing a report alone does not hide content.

## Booking and payment operations

- Apply migrations 015–019 before starting this version. Pending bookings reserve distinct physical rooms at one property for the same dates. A room change keeps the original reservation until the difference is settled. An expired additional payment releases the requested availability. Refund-dependent changes require administrator follow-up before arrival.
- Dates and cutoffs use Asia/Ho_Chi_Minh. Customers may cancel eligible confirmed units for their allocated net value before the arrival date. Partners can check in guests from 14:00 until scheduled checkout, report absence from 22:00, and record departure after check-in. Only checked-out units earn points.
- Review mismatched transfers in Admin. For a refund, create the request, approve, record the transfer with its reference and evidence, then confirm completion. Reuse the same request ID on retries. Perform bank transfers outside the app and verify the bank statement before confirming. In-app notices do not require mail credentials.
- Review partner settlements monthly. The default commission is 10% (stayfinder.settlement.commission-percent). Record a unique transfer reference and HTTPS evidence after payout. The customer download is a payment receipt, not a tax invoice.

## Schema migration (`000`–`026`, 27 SQL migrations)

Shipped migration chain (`Backend/db/migrations/`):
- `000_baseline.sql` — initial baseline schema for empty databases
- `001_public_local_auth_integrity.sql` — local auth integrity & removal of external auth FK dependency
- `002_backend_capabilities.sql` — capacity, holds, rewards ledger, moderation, and opening balance preservation
- `003_operations_pagination.sql` — keyset/offset operations pagination indexes
- `004_booking_invariants.sql` — PostgreSQL GiST date-overlap exclusion constraint & booking integrity triggers
- `005_lifecycle_retry.sql` — bounded lifecycle retry & quarantine tracking
- `006_reward_outbox_bigint.sql` — transactional reward outbox & `bigint` point ledger precision
- `007_booking_completion_deferral.sql` — bounded partner completion deferral metadata
- `008_payment_ledger_reconciliation.sql` — incoming transfer ledger, anomaly case state machine, and refund records
- `009_partner_promotions.sql` — partner promo codes, percentage discounts, and usage quotas
- `010_partner_review_replies.sql` — official partner review replies
- `011_audit_remediation_and_perf_indexes.sql` — pre-check-in `BOOKING_CANCELLED_REFUND` anomaly constraints, nullable-transfer refund support, `booking_partner_owners` ownership mapping, 64-bucket statement-trigger ACID rollups (`operations_booking_rollup`, `operations_payment_rollup`), and covering management read indexes
- `012_partner_intake.sql`, `013_password_reset.sql` and `014_email_verification.sql` add partner intake, password resets and pending signups. For a development database that already ran the old PR #17 migrations, see [account upgrade notes](account-flows.md) before running the migration tool.

Operational rules:
- **Runner:** `python3 Backend/scripts/migrate-database.py` (stdlib Python + `psql`). Acquires PostgreSQL advisory lock `7368279453`, ensures `stayfinder_meta.schema_migrations(version, filename, sha256, applied_at)`, aborts on any SHA-256 drift against `src/main/resources/db/migrations.sha256`, and applies pending files among `000`–`026` in order. After adding a new migration file, regenerate the manifest via:
  ```bash
  (cd Backend/db/migrations && sha256sum 0*.sql > ../../src/main/resources/db/migrations.sha256)
  ```
  Never edit an already-applied migration; always add a new numbered SQL file.
- **Safe baseline recording (`--record-only --baseline-up-to <prefix>`):** For an existing database that already had an earlier prefix applied manually, `--record-only` **requires `--baseline-up-to <prefix>`** (for example, `python3 Backend/scripts/migrate-database.py --record-only --baseline-up-to 010`). It validates the prefix unambiguously and records **only** migrations up to that prefix so unexecuted newer migrations (`011`, etc.) are never falsely marked applied. Follow immediately with a normal `python3 Backend/scripts/migrate-database.py` run to execute remaining pending SQL migrations.
- **Startup verifier:** `SchemaMigrationVerifier` (`VERIFY_MIGRATIONS`, default `true`) refuses application startup if any migration in `000`–`026` is missing from `stayfinder_meta.schema_migrations` or has a mismatched SHA-256 digest. Unit-only tests default `${VERIFY_MIGRATIONS:false}`, whereas `scripts/test-database.sh` exports `VERIFY_MIGRATIONS=true`.
- **Pre-migration audit:** Run `psql -v ON_ERROR_STOP=1 -f Backend/db/audits/booking_hardening.sql` (read-only; case-insensitive `LOWER(p.status) = 'success'` check) before applying `004`–`011` on legacy data; every summary row must report `offending_rows = 0`.
- **Migration test suite:** `python3 Backend/scripts/test-migrations.py` (`13/13` tests) exercises legacy balance preservation, replay safety, rollback on corrupt balances, the full `000`–`026` chain, idempotent re-runs (`DROP SCHEMA IF EXISTS stayfinder_meta CASCADE` isolation on `stayfinder_migration_test`), `--record-only --baseline-up-to` safety, SHA-256 tamper detection, and the read-only hardening audit.

## Datasource, Supabase pooler (`:6543`), proxies, and environment configuration

### Supabase Supavisor Transaction Pooler (`:6543`) requirement

When connecting to Supabase via Supavisor Transaction Pooler on port **`:6543`**, you **must append `&prepareThreshold=0`** to `SPRING_DATASOURCE_URL` so PgJDBC disables server-side named prepared statements across pooled backend connections (preventing `ERROR: prepared statement "S_1" already exists`):

```dotenv
SPRING_DATASOURCE_URL=jdbc:postgresql://aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require&prepareThreshold=0
SPRING_DATASOURCE_USERNAME=postgres.<project-ref>
SPRING_DATASOURCE_PASSWORD=<your-password>
```

For local development (`docker compose up -d` on `:5432` or `bash dev.sh` on `:49516`), direct PostgreSQL connections can keep default prepared-statement caching.

### Key runtime environment variables (`Backend/.env.example`)

| Property / env | Default | Purpose |
| --- | --- | --- |
| `VERIFY_MIGRATIONS` | `true` | Startup `000`–`026` migration ledger and SHA-256 check |
| `AUTH_FORWARD_HEADERS_STRATEGY`, `AUTH_TRUSTED_PROXY_REGEX`, `AUTH_REMOTE_IP_HEADER`, `AUTH_PROTOCOL_HEADER` | `none`, empty | Trusted reverse-proxy client IP extraction (`X-Forwarded-For` ignored by default to prevent rate-limit spoofing) |
| `AUTH_LOGIN_IP_ATTEMPTS` / `AUTH_REGISTRATION_ATTEMPTS` / `AUTH_LOGIN_ATTEMPTS` / `AUTH_RATE_LIMIT_WINDOW` / `AUTH_RATE_LIMIT_CAPACITY` | `50` / `10` / `10` / `PT15M` / `10000` | Per-instance Caffeine auth rate limits |
| `CACHE_DETAIL_TTL_SECONDS`, `CACHE_METADATA_TTL_SECONDS` | `30`, `60` | Per-instance Caffeine TTLs (`30s` accommodation detail, `60s` catalog metadata) |
| `STAYFINDER_BOOKING_HOLD_MINUTES` | `15` | Pending booking hold window in minutes |
| `STAYFINDER_PROMOTION_MAX_PER_USER` (`stayfinder.promotion.max-per-user`) | `1` | Per-customer redemption cap per partner promo code |
| `STAYFINDER_ALLOW_LOOPBACK_HTTP_IMAGES` | `false` | Permits `http://127.0.0.1` / `http://localhost` image URLs in local dev/sandbox only (`HTTPS` enforced in production) |
| `BOOKING_MOCK_BASE_URL` / `AGODA_MOCK_BASE_URL` | `http://localhost:8091` / `:8092` | OTA price comparison upstream URLs (loopback/localhost/`.local` automatically sets `dataMode = "SANDBOX"`) |
| `SEPAY_WEBHOOK_SECRET`, `SEPAY_BANK_ACCOUNT_NUMBER`, `SEPAY_BANK_CODE` | empty, empty, `MB` | HMAC webhook verification secret and receiving bank metadata for `PaymentResponse.qrImageUrl` / VietQR |
| `PAYMENT_RECONCILIATION_ENABLED`, `SEPAY_API_BASE_URL`, `SEPAY_API_TOKEN` | `false`, `https://my.sepay.vn`, empty | Optional background SePay polling reconciliation (`H1`) |
| `REWARDS_OUTBOX_DELAY_MS` | `30000` | Transactional loyalty reward outbox sweep interval (`M2`) |

**Reconciliation & Quarantine operations:**
- **H1 reconciliation cutover:** Keep `PAYMENT_RECONCILIATION_ENABLED=false` while using direct webhooks. Before enabling polling in a shared account, trigger a bounded dry run from `/api/admin/payment-reconciliation/runs` without advancing the watermark, inspect `/api/admin/payment-transfers` (`APPLIED`, `EXCEPTION`, `DUPLICATE`, `OBSERVED_ONLY`) and `/api/admin/payment-anomalies`, then enable watermark advancement. All anomaly mutations require a note, `version` (optimistic `409` protection), and—for `RESOLVE_MANUAL`—a non-blank `evidenceReference`.
- **M1/M2 quarantine:** Booking lifecycle jobs or reward outbox rows failing 8 attempts enter `QUARANTINED` with sanitized `last_error`. Inspect and requeue them via `/api/admin/jobs/bookings/quarantined` and `/api/admin/jobs/rewards-outbox/quarantined`.
- **Multi-instance safety:** Background schedulers claim rows with `FOR UPDATE SKIP LOCKED`, a 2-minute lease, and verified `claimToken` ownership (`stayfinder.scheduling.enabled=false` disables background sweeps when needed). Pagination across controllers enforces `Paging.MAX_OFFSET = 10_000`.

## Authentication and RBAC

- Registration always creates `CUSTOMER`. `/api/partner/**` requires `PARTNER`; `/api/admin/**` requires `ADMIN`; `POST /api/partner-applications` is `CUSTOMER`-only (supporting re-application if a former partner was demoted back to `CUSTOMER`).
- Every authenticated request loads current `enabled`, `role`, and `auth_version` from PostgreSQL. Logout, password change, role transitions, and account locking increment `auth_version` to revoke older tokens immediately.
- `PUT /api/users/me/password` validates the current password and returns `400 VALIDATION_ERROR` (not `401`) when the current password is wrong so active client sessions are not mistakenly wiped as expired tokens.
- Locking a Partner (`enabled = false`) immediately hides all their properties and rooms from public search, detail, room lookup, and booking creation, and re-verifies partner status under room lock during payment confirmation (`BOOKING_CONFIRMATION_BLOCKED` refund case if disabled mid-hold). Partners cannot book or review their own properties (`403`).

## Booking, price comparison, payment, and refund rules

- **Single physical room & overlap protection:** One `room` row represents one physical room (`quantity = 1`), whole VND server-calculated pricing, and immutable commercial snapshots. New bookings lock `accommodation -> room` (matching partner edits) and rely on PostgreSQL's GiST exclusion constraint (`004_booking_invariants.sql`) to reject overlapping holds/confirmations with `409 Conflict`.
- **Checkout price lock & per-user promo cap:** `CreateBookingRequest` accepts optional `@Positive BigDecimal expectedTotalPrice`; if the server-computed total differs (e.g., concurrent rate approval), `POST /api/bookings` fails closed with `409 CONCURRENT_UPDATE`. Partner percentage promotions enforce `stayfinder.promotion.max-per-user` (default `1` per customer) alongside global `usageLimit` and minimum spend.
- **Honest OTA price comparison:** `PriceComparisonService` sets `dataMode = "SANDBOX"` whenever any configured provider host is loopback/localhost/`.local` (otherwise `"LIVE"`), validates `pricePerNight * nights + taxesAndFees == totalPrice` (`PROVIDER_ERROR` on malformed math), computes `bestValue` purely from the numerical minimum `AVAILABLE` total across StayFinder and OTAs, and sets StayFinder `refundable = checkIn.isAfter(today)`.
- **Hold window & pre-check-in paid cancellation:** Default hold is `15` minutes (`stayfinder.booking.hold-minutes=15`); expired holds immediately stop blocking availability and transition to `CANCELLED` (`EXPIRED`). Owners can cancel:
  1. Unpaid `PENDING` bookings (idempotent).
  2. **Paid `CONFIRMED` bookings strictly before check-in (`today < checkIn` in `Asia/Ho_Chi_Minh`)**: atomically transitions the booking to `CANCELLED`, releases `USED`/`RESERVED` partner promotion and reward voucher (`releaseConfirmed`), deletes unprocessed `booking_reward_outbox` rows, and opens an `OPEN` `PaymentAnomaly` refund case (`BOOKING_CANCELLED_REFUND`, `refundDueAmount = paidAmount`). Attempting to cancel on or after check-in returns `409 BOOKING_INVALID_STATE`.
- **Payment issuance guard & VietQR metadata:** `PaymentServiceImpl.create()` and `pending()` refuse to issue unpayable instructions (`503 PAYMENT_INTAKE_UNAVAILABLE` if neither `SEPAY_WEBHOOK_SECRET` nor active `VERIFIED_SHARED` reconciliation is configured) and reject expired holds (`409`). `PaymentResponse` exposes `receivingBankCode` and `qrImageUrl` (`https://qr.sepay.vn/img?...`) when bank account and bank code are configured.
- **Signed SePay webhooks, anomalies, and refunds:** Signature verification follows [SePay HMAC authentication](https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc) (`<timestamp>.<raw_body>`, HMAC-SHA256, 300-second window, unique `providerTransactionId`). When `code` is omitted by a bank, `SepayWebhookProcessor` extracts an unambiguous `SF...` payment code from `content`/`description`. Transient DB/lock failures propagate for retry instead of stranding money in exception cases. All valid signed deliveries return **`HTTP 200` (`{"success": true}`)**:
  - **Exact amount & active hold:** Marks payment `SUCCESS` and booking `CONFIRMED`.
  - **`OVERPAID` (`transferAmount > booking.totalPrice`) & active hold:** **Confirms the booking (`CONFIRMED` / `PaymentStatus.SUCCESS`)** AND opens an `OVERPAID` anomaly case (`refundDueAmount = transferAmount - booking.totalPrice`) for partial refund of the excess amount.
  - **`UNDERPAID`, expired/cancelled `LATE_PAYMENT`, `BOOKING_CONFIRMATION_BLOCKED`, or `UNMATCHED`:** Keeps the booking unconfirmed and records the anomaly/refund case in `payment_anomalies`.
  - **Admin refund completion:** Cases with `refundDueAmount > 0` cannot be dismissed without refunding, and `identityConflict` cases block automatic refund creation until verified. When Admin completes refund(s) reaching `>= payment.amount` via `POST /api/admin/payment-refunds/{id}/complete`, `Payment.status` transitions to **`PaymentStatus.REFUNDED`**.
- **Completion, loyalty points, and reviews:** Confirmed stays complete after `12:00` (`Asia/Ho_Chi_Minh`) on check-out day; Partner completion deferral is strictly capped at `originalCheckOutCutoff + 24h`. Completed stays earn `1` point per `1,000 VND` paid (`1,000` points redeems a `10,000 VND` voucher, min spend `100,000 VND`, 30-day validity, UUID `idempotencyKey`). Reviews require an owned `COMPLETED` booking, cannot be edited once the Partner replies (`409`), and cannot be deleted & re-posted if hidden by Admin moderation (`403`).

## Search, recommendations, and cache

- **Search:** Executes server-side and returns the cheapest **matching** room (`matchedRoomId` / `matchedPrice`) satisfying date non-overlap, guest capacity, and price bounds simultaneously, with deterministic ID tie-breakers.
- **Recommendations:** Scores up to `200` eligible `ACTIVE` properties against the user's `50` most recent preferences (favorites and completed stays ordered by recency, using historical booking snapshot prices and a true even-size median budget), **excluding properties already booked or favorited** (falling back only when 100% of the catalog has already been seen). No external AI/ML claim is made.
- **Per-instance Caffeine cache (`application.yaml`):**
  - **Accommodation detail DTOs:** **TTL `30` seconds** (`CACHE_DETAIL_TTL_SECONDS=30`), maximum `2,000` entries. Keys include property ID and optimistic `version`; every public detail request checks current `ACTIVE` & owner-enabled state in PostgreSQL under a `REPEATABLE_READ` snapshot, and domain change events evict after commit.
  - **Catalog metadata (`accommodation_type`, `features`, `room_type`):** **TTL `60` seconds** (`CACHE_METADATA_TTL_SECONDS=60`), maximum `100` entries.
  - `stayfinder.cache.enabled=false` disables caching; availability, auth, balances, bookings, and payments are never cached.

## OpenAPI contract and performance benchmarks

Regenerate and verify the checked-in OpenAPI contract (`84` paths, `97` operations, `76` schemas):

```bash
python3 -B scripts/generate-openapi.py
python3 -B scripts/generate-openapi.py --check
```

### Synthetic benchmark reproduction (`< 300ms` p95 across all 6 operations read workloads)

Create an **empty disposable local database `stayfinder_benchmark_test`**, apply all **27 migrations (`000`–`026`)** via `python3 scripts/migrate-database.py`, and load `db/fixtures/benchmark.sql` (`1,000` properties, `10,000` rooms, `100,000` bookings/payments/ledger rows, `10,000` reviews). Run the application with `src/test/resources/application-benchmark.yaml` (`stayfinder.scheduling.enabled=false`, synthetic test JWT key — never use in real deployments):

```bash
# Public catalog / detail / availability / personal booking / wishlist benchmark
bash scripts/benchmark-suite.sh
python3 scripts/summarize-benchmark.py

# Partner & Admin management read/write operations benchmark
python3 scripts/benchmark-operations.py --port 58091 --clients 20 --warmup 30 --seconds 300 --rounds 3 \
  --output docs/evidence/performance-operations-optimized.json
```

With `booking_partner_owners` (`BookingPartnerOwner`) + `EXISTS`-based ownership predicates (`REPEATABLE_READ` statistics snapshot, zero row-multiplying joins), 64-bucket statement-trigger-maintained ACID rollups (`operations_booking_rollup`, `operations_payment_rollup` guarded by ordered `pg_advisory_xact_lock` shard locks and `AFTER TRUNCATE` rebuild triggers), batch promotion summary queries, and the covering composite indexes in `011_audit_remediation_and_perf_indexes.sql`, all 6 Partner & Admin management read workloads (`admin-statistics` `15.59 ms`, `partner-statistics` `16.01 ms`, `admin-payments` `16.25 ms`, `partner-payments` `16.74 ms`, `admin-bookings` `18.83 ms`, `partner-bookings` `19.56 ms` worst-round `p95`) easily meet the **`p95 < 300 ms`** budget (`passed: true` / `latency_budget_met: true`), recorded in `docs/evidence/performance-operations-optimized.json` and `docs/evidence/operations-optimized-summary.json`.

## Verified SePay sandbox and local simulator delivery

Sanitized E2E verification is recorded in `docs/evidence/sepay-sandbox-e2e.json` and `docs/evidence/three-role-qa.md`. StayFinder supports two equivalent HMAC-verified delivery paths targeting the local Backend webhook (`http://127.0.0.1:49517/api/payments/webhook/sepay` under `bash dev.sh`, or `:8080` in manual mode):

1. **Built-in Local Signed-HMAC Simulator (`bash dev.sh --offline-sepay` or automatic fallback on `:49518`):** Signs exact `<timestamp>.<raw_json>` payloads with `SEPAY_WEBHOOK_SECRET` (`X-SePay-Timestamp` + `X-SePay-Signature`) and supports custom `amount`, `code`, `content`, and `omit_code` overrides via browser UI (`http://127.0.0.1:49518`) or `POST /api/simulate` to exercise Exact Pay, `UNDERPAID`, `OVERPAID` (confirms booking + partial refund case), memo-only `SF...` extraction, duplicate replay, and `UNMATCHED` transfers completely offline.
2. **Official SePay Cloud CLI Relay:** Authenticate your SePay Test Mode session in an ignored directory, configure paycode prefix `SF` (suffix length `26`, `NumberAndLetter`), pass the random webhook secret via stdin (`--secret -`), and forward signed webhooks to Backend port **`:49517`**:
   ```bash
   sepay webhook listen --forward http://127.0.0.1:49517/api/payments/webhook/sepay --forward-retries 0
   ```
   Simulate transfers with `sepay sandbox simulate payment_in --override content=<full_28_char_SF_code>` (avoiding CLI `--code`'s 10-character truncation). Revoke/logout the CLI session after testing and never commit raw headers, tokens, or credentials.
