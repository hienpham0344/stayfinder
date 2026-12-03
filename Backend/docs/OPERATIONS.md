# Backend verification and operation

## Local prerequisites

Java 21, Maven Wrapper (`bash ./mvnw`), PostgreSQL 16+, Python 3 for the optional benchmark. Application runtime dependencies added by this work are only Spring Cache and Caffeine. Do not upgrade the existing Spring Boot parent to run these instructions.

Normal startup still reads `.env` and validates the schema. Tests instead set `spring.config.location=classpath:application-test.yaml` in Surefire, so they do not import `.env` or production datasource configuration. The default `mvnw test` runs unit/HTTP tests and skips explicitly gated PostgreSQL integration classes.

```bash
cd Backend
bash ./mvnw test
```

For integration tests, create a **disposable local database named `stayfinder_test`** owned by `stayfinder_test`. Set `PGHOST=127.0.0.1`, `PGPORT` (default 55439), `PGUSER`, and `PGPASSWORD` as needed. Credentials are environment variables, never command arguments or tracked files.

```bash
bash scripts/test-database.sh
```

The script accepts local hosts only and applies `000`–`008` through `migrate-database.py` only when the schema is empty (or already has a migration ledger). It then runs `verify -Dstayfinder.integration=true`. Integration fixtures check `current_database()` before truncating their explicit table set. Never give this database name to a database containing valuable data. The GitHub workflow checks the generated API contract and provisions a fresh PostgreSQL service on each job; hosted run [44536539225](https://github.com/hienpham0344/stayfinder/actions/runs/44536539225) succeeded on commit4fadfcc with141 Maven tests and6 migration tests. `docs/evidence/ci-hosted.json` records the exact commit and artifact counts.

## Schema migration

- **Runner:** `python3 Backend/scripts/migrate-database.py` (zero dependencies; needs `psql` and the `PG*` variables). One psql session takes advisory lock `7368279453`, creates `stayfinder_meta.schema_migrations(version, filename, sha256, applied_at)`, aborts on checksum drift of any applied file, then applies pending `000`–`008` in order. Files are also checked against `src/main/resources/db/migrations.sha256`; after editing a migration regenerate it with `cd Backend/db/migrations && sha256sum 0*.sql > ../../src/main/resources/db/migrations.sha256`. Applied migrations must never be edited; add a new file. `--dry-run` prints the SQL; `--record-only` records a database already migrated by hand (verify first!).
- **Startup verifier:** `SchemaMigrationVerifier` (`VERIFY_MIGRATIONS`, default `true`; PostgreSQL only) refuses to start if a shipped migration is unrecorded or has a different checksum. Databases migrated by hand need `--record-only` once, or `VERIFY_MIGRATIONS=false` temporarily. Tests set it to `false`.
- **Fresh database:** run the runner. **Existing database:** never run `000`; back up, review `001` (removes the Supabase Auth FK), then run the runner (`--record-only` for already applied files).
- **Pre-migration audit (004–008):** run `psql -v ON_ERROR_STOP=1 -f Backend/db/audits/booking_hardening.sql` against a post-003 schema; every summary row must show `offending_rows = 0` before `004` (and `006`). It is read-only.
- **Write freeze:** `004` adds overlap/uniqueness constraints and `006` rewrites reward columns to `bigint`; stop the application (or block writes to `bookings`, `booking_details`, `reward_*`) for the duration, then deploy the new build. Rolling back needs the pre-migration backup; no destructive down migrations ship.
- `002` preserves existing reward balances using opening ledger entries. It refuses negative balances and pending bookings with unknown creation time. Existing pending bookings receive `created_at + 15 minutes`; room capacity defaults conservatively to one and must be reviewed.
- Test-only roles/accounts are fixtures, not seed data. The initial administrator is provisioned by a database operator; there is no public admin creation endpoint.

`python3 scripts/test-migrations.py` exercises legacy balance preservation, replay, rollback, the full `000`–`008` chain via the runner, idempotent re-run, SHA-256 tamper detection and the read-only audit. It resets only the local `stayfinder_migration_test` database (opt-in marker). CI runs both suites.

## Configuration, proxies and multi-instance operation

| Property / env | Default | Purpose |
|---|---|---|
| `AUTH_FORWARD_HEADERS_STRATEGY`, `AUTH_TRUSTED_PROXY_REGEX`, `AUTH_REMOTE_IP_HEADER`, `AUTH_PROTOCOL_HEADER` | `none`, empty | **H2 trusted proxy.** By default `X-Forwarded-For` is ignored, so a direct client cannot spoof its rate-limit key. Behind a reverse proxy set e.g. `AUTH_TRUSTED_PROXY_REGEX=10\.0\.0\.\d+`, `AUTH_REMOTE_IP_HEADER=X-Forwarded-For`, `AUTH_PROTOCOL_HEADER=X-Forwarded-Proto`; the proxy must overwrite (not append to) client-supplied values and the app port must not be reachable except through it. |
| `AUTH_LOGIN_IP_ATTEMPTS` / `AUTH_REGISTRATION_ATTEMPTS` / `AUTH_LOGIN_ATTEMPTS` / `AUTH_RATE_LIMIT_WINDOW` / `AUTH_RATE_LIMIT_CAPACITY` | 50 / 10 / 10 / `PT15M` / 10000 | Auth rate limits (in-memory per instance; N instances multiply the effective limit). |
| `CACHE_DETAIL_TTL_SECONDS`, `CACHE_METADATA_TTL_SECONDS` | 30, 60 | L2 caches are per instance; staleness is bounded by the TTL. |
| `REWARDS_OUTBOX_DELAY_MS` | 30000 | **M2** reward outbox poll interval. |
| `PAYMENT_RECONCILIATION_ENABLED`, `..._POLL_DELAY_MS`, `PAYMENT_TRANSFER_RETRY_DELAY_MS` | `false`, 60000, 30000 | **H1** reconciliation. Also needs `SEPAY_API_TOKEN`, `SEPAY_API_BASE_URL`, `SEPAY_BANK_ACCOUNT_NUMBER`. |
| `VERIFY_MIGRATIONS` | `true` | Startup migration ledger check. |

`hibernate.jdbc.log.errors=false` keeps raw SQL error dumps out of logs; clients get a sanitized error body.

**H1 reconciliation cutover.** Keep it disabled while `008` is applied and webhooks are verified. Then set the bank account and token, enable it, and request a bounded run through the admin API first without advancing the watermark; review cases and refunds (`/api/admin/payment-*`) and only then allow runs that advance the watermark. Disabling the flag stops polling; webhook intake keeps working. Every payment case needs a note, evidence reference and the current `version` (stale writes get 409).

**M1/M2 quarantine.** Bookings whose lifecycle job and rewards whose outbox row failed 8 attempts are `QUARANTINED` with a sanitized `last_error`. Inspect via the admin APIs backed by `listQuarantined`, fix the cause (e.g. `POINTS_CAP_EXCEEDED`), then `requeueQuarantined`. Never edit balances by hand.

**Multiple instances.** Schedulers claim rows with `FOR UPDATE SKIP LOCKED` plus a 2-minute lease, so several instances can run without double processing; leases expire if an instance dies. Migrations are serialized by the PostgreSQL advisory lock, so concurrent deploys of the runner are safe. Rate limiter and caches stay per instance.

## Authentication and roles

Registration always creates `CUSTOMER`. Personal APIs accept enabled authenticated accounts. `/api/partner/**` requires `PARTNER`; `/api/admin/**` requires `ADMIN`. `/api/partner-applications` POST is CUSTOMER-only. Role is read from the database on each authenticated request. A disabled account or mismatched `auth_version` cannot use an old token. Logout revokes all account sessions, as does password change; role changes and locking also revoke tokens. Legacy JWTs without a version work only while the stored version is zero and expire normally.

Updating a profile accepts only `fullName`, `phone`, and `avatarUrl`. Changing a password requires the current password. Unknown/disabled accounts still perform a dummy BCrypt match for normal-size login passwords. Authentication rate limits are per instance, with bounded Caffeine storage, remote socket address only, and no trust in forwarded proxy headers.

Default limiter properties: `stayfinder.security.login-attempts=10`, `registration-attempts=10`, `rate-limit-window=PT15M`, `rate-limit-capacity=10000`. Login is limited by normalized account fingerprint and by IP (five times the account limit). Multi-instance deployment requires a reviewed shared limiter and trusted proxy configuration.

## Booking/payment/rewards rules

- One `room` row is one physical room. A booking has quantity one, a positive guest count no greater than capacity, whole VND prices computed by the server, and immutable commercial snapshots. Booking dates and availability share the Vietnam calendar and a maximum 365-night interval.
- `stayfinder.booking.hold-minutes=15`. Availability ignores expired holds without waiting for the scheduler. Expiry sets `CANCELLED`/`EXPIRED`; user cancellation is only for unpaid bookings. A cancelled request is idempotent.
- Scheduler default delay: 60000 ms; disable with `stayfinder.scheduling.enabled=false`. Paid confirmed stays complete after checkout (`12:00`, `Asia/Ho_Chi_Minh`, configurable), with per-booking transactions and idempotent points. No automatic completion for unmatched payment totals.
- Only a valid signed SePay webhook confirms payment. Signature input is timestamp + `.` + exact raw body; timestamp window is 300 seconds. Provider transaction IDs are unique. Signed rejected transfers are retained in `payment_anomalies`; admin reads them without changing payment history.
- Webhook processing releases its transaction before recording a rejected transfer, avoiding nested-transaction connection exhaustion. Confirmation and payment creation serialize on the physical room before the booking. New bookings lock accommodation before room, matching partner edits, so a waiting booking cannot use a room changed by a newly PENDING property. Voucher consumption checks the expected voucher and expiry after waiting for its lock.
- Rewards default: one point per 1000 VND actually paid, earned after completion. Catalog seed: 1000 points buys a 10000 VND discount, minimum spend 100000 VND, expiry 30 days. Existing balances are preserved, not reset or re-granted. Replaying migration 002 never creates an opening entry for an account with ledger history; a ledger/balance mismatch aborts the migration for explicit reconciliation.
- Redemptions require a client-generated UUID `idempotencyKey`; retries reuse it. Insufficient points fail atomically. A voucher is reserved during booking, consumed on payment, released on cancellation/expiry, and can be used once. If valid when reserved it remains held through that booking's payment window. Expired unused vouchers do not refund points.
- Reviews require the owner's completed booking. Public queries exclude hidden reviews and unpublished properties. Administrative moderation keeps an audit trail.

## Search, recommendations, cache

Search/filter/pagination execute on the server. Search returns the cheapest **matching** room and its price, not a cheaper room that fails capacity/date/price filters. `matchedRoomId`/`matchedPrice` identify that room. Pagination uses stable ID tie-breakers and bounded page sizes. Legacy list endpoints are retained for compatibility; prefer paginated endpoints for growing datasets.

Recommendations rank at most 200 eligible current properties, based on the current account's wishlist/completed stays: matching type, shared amenities, similar price, then review rating/count and stable ID. New users receive the same bounded fallback. No AI/external service is called; this bounded heuristic is not a claim of ML recommendation quality.

Cache is for one application instance:

- Detail DTOs: TTL 60 seconds, maximum 2000 entries. Keys include property ID/version; each public detail request first checks current ACTIVE state in PostgreSQL. Changed events evict after commit. Public eligibility/version and cache-miss metadata share a REPEATABLE_READ snapshot to avoid publishing unapproved concurrent metadata.
- Type/feature/room-type metadata: TTL 10 minutes, maximum 100 cache entries; metadata is read-only through these APIs.
- `stayfinder.cache.enabled=false` disables it. Detail limits are configurable with `detail-ttl-seconds` and `detail-max-size`.
- No caching of availability, authorization, rewards balances, booking or payment state. Multiple replicas require a separate cache consistency decision before scaling.

## Evidence and benchmark reproduction

Create a second **empty disposable database `stayfinder_benchmark_test`**, apply `000`–`003`, then `db/fixtures/benchmark.sql`. Fixture checks the database name and refuses nonempty users. It creates 1000 properties, 10000 rooms, 100000 bookings/payments/ledger rows, and 10000 reviews.

Run the app on localhost with a separate config (`spring.config.location`), this benchmark database, scheduler off, and the public fixture JWT key from `application-test.yaml`. Never use that key for a real environment. `scripts/benchmark.py` only addresses `127.0.0.1`; its fixed tokens are synthetic fixture identities. Do not point a real deployment at this database name/key.

```bash
python3 scripts/benchmark.py --port 58091 --clients 20 --warmup 30 --seconds 300 --rounds 3 --output /tmp/performance.json
```

Wait for `/actuator/health` to report UP before starting; warmup errors invalidate that round. The workload measures catalog/detail/availability/booking reads and idempotent favorite writes. It does **not** establish a latency SLA for every write endpoint, payment network calls, WAN/mobile networks, or every admin aggregate. Report each workload separately. Concurrent benchmark and desktop processes can affect timings; compare under the same hardware/load.

`db/fixtures/explain.sql` records actual SELECT plans using `EXPLAIN (ANALYZE,BUFFERS)`. Evidence includes before/after the operation pagination index, and separate cache-on/off measurements. Budget tests count ORM SQL for booking pages/availability and verify public detail miss/hit behavior. SQL timing is not the same as total HTTP latency.

Run the paired cache comparison from `Backend/` after packaging:

```bash
bash scripts/benchmark-suite.sh
```

It uses `src/test/resources/application-benchmark.yaml`, saves completed rounds under `docs/evidence/`, and saves server logs under ignored `target/benchmark-logs/`. The six workloads are catalog, hot detail, varied detail, availability, personal booking page, and idempotent wishlist PUT. Each cache mode performs three 30-second warmups and three 300-second measured rounds with 20 clients.

The provider signature implementation follows the [official SePay HMAC authentication guide](https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc): timestamp plus exact raw body, HMAC-SHA256, constant-time comparison and a five-minute window. Configure a JSON HMAC webhook in SePay Test mode. Successful receipt returns HTTP 200 and `{"success": true}`; older per-account webhook configurations may require 201 according to [SePay's integration guide](https://docs.sepay.vn/tich-hop-webhooks.html), so verify the chosen sandbox configuration. Local signed fixtures do not prove external delivery from SePay.

After both cache modes finish, run `python3 scripts/summarize-benchmark.py`. It refuses incomplete rounds, retains per-round percentiles, checks the scoped latency/error budgets, and writes `docs/evidence/benchmark-summary.json`.

Regenerate the checked-in OpenAPI YAML (JSON-compatible YAML) with `python3 scripts/generate-openapi.py`. An integration test compares every application route against the document. Review business descriptions when behavior changes; the generator does not replace contract review.


## ADMIN/PARTNER and booking/payment load

Run `python3 scripts/benchmark-operations.py --port 58091 --clients 20 --warmup 30 --seconds 300 --rounds 3 --output docs/evidence/performance-operations.json` against the same synthetic fixture. It verifies the fixture before writes, then reads admin/partner statistics, booking/payment pages and creates a booking, creates its pending payment and cancels the unpaid booking. It retains this synthetic history and records count deltas, errors, per-workload percentiles and sampled pool metrics. A nonzero exit means errors or a scoped p95 budget failure; a short smoke run is not full acceptance. Do not run against real data.

## Verified SePay sandbox delivery

The sanitized result is `docs/evidence/sepay-sandbox-e2e.json`. Test mode was exercised through official SePay CLI 0.1.9 using a synthetic ACB account, a JSON HMAC listen-only webhook and a separate backend on loopback58092. No live transfer or public server was used. The CLI session was revoked/logged out afterward.

To repeat with your own sandbox session: approve the official device login yourself, keep CLI credentials in an ignored private directory, create a synthetic bank account and a listen-only HMAC webhook. Generate a private random shared secret; pass it through stdin to CLI `--secret -` and to the backend environment, never through argv or Git. Configure paycode prefix `SF`, suffix length26, type `NumberAndLetter`, active/detection enabled. Use `sandbox simulate payment_in --override content=<full payment code>`: CLI `--code` has a ten-character limit and must not truncate the application's 28-character payment code. Relay with `webhook listen --forward http://127.0.0.1:58092/api/payments/webhook/sepay --forward-retries 0`; omit payload/header printing.

Create bookings via authenticated fixture APIs, simulate the exact payment amount and assert SUCCESS/CONFIRMED; replay the same provider transaction and assert no extra effect. Test mismatched amount, cancelled booking and expired hold: each must remain unpaid, produce a reconciliation anomaly and reject confirmation. Expiry can be controlled on a specifically identified synthetic booking in the disposable database. Stop only your isolated processes, revoke/logout the CLI session and publish only sanitized statuses/counts, never raw bank/credential/header dumps. See [paycode configuration](https://developer.sepay.vn/vi/tien-ich-khac/test-mode/cau-hinh) and [HMAC authentication](https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc).


The operations count-query investigation found a poor generic prepared plan for nullable `bookingId`; repository dispatch now generates separate statements with/without that filter. The isolated SQL plans are in `operations-prepared-plan-investigation.json`. This is not a reason to disable prepared statements globally. Default-pool, parallel0 and pool4 smoke probes are retained in `operations-runtime-experiments.json`; neither runtime probe met the complete read budget and no runtime experiment was promoted into application configuration. Reproduce the final full comparison using the same `application-benchmark.yaml`, heap256/768MB, pool10, default PostgreSQL parallel settings and fresh documented fixture history. Do not tune settings between measured rounds or delete cancelled booking/payment history to improve numbers.


The earlier operations comparison is `docs/evidence/operations-optimized-summary.json`: it met the three write budgets but missed all six read budgets. The after-run summary combines two completed rounds and one replacement round after an interruption; do not treat it as three identical fresh-dataset rounds.

The clean, isolated three-round query-split run is `docs/evidence/performance-operations-query-split.json`. It used a fresh 100,000-booking/payment fixture, 20 clients, 30-second warmup, and three 300-second rounds; it recorded 66,553 measured requests with zero HTTP or warmup errors. The run retained its synthetic write history (8,063 bookings and payments); no rows were deleted. Read p95 medians across the three sequential rounds were admin bookings 328 ms, admin payments 333 ms, admin statistics 437 ms, partner bookings 554 ms, partner payments 559 ms, and partner statistics 891 ms, all above the 300 ms target. Write p95 medians were 305–320 ms, within the 700 ms target. Pool samples repeatedly showed all 10 connections active with 7–10 requests pending. Later rounds also ran against the accumulated cancelled-booking/payment history, so the rising p95 is not an isolated query-only comparison. This confirms the repository query split removes the poor nullable-filter plan, but the full read-latency target remains unmet. Do not claim complete latency acceptance or tune production pool settings from this run alone.

The separate one-minute pool20 diagnostic is `docs/evidence/performance-operations-pool20-smoke.json` and used a new 100,000-row fixture. It made 3,994 requests with zero errors and one transient pool-pending sample (maximum 1; no sustained queue). Admin booking/payment page p95 improved to 152/132 ms, but admin statistics was 465 ms; partner booking/payment pages were 875/856 ms and partner statistics was 1,669 ms. Writes were 101–154 ms p95. The larger pool therefore does not fix the expensive partner reads and was not adopted. Read-only `EXPLAIN ANALYZE` measured partner booking counts at 164 ms and payment revenue at 174 ms on that local fixture; a combined materialized-CTE candidate took 734 ms and was rejected. These measurements justify further query/model work, not a production connection-pool increase.

`android-smoke.json` records the Expo SDK 57 Go installation failure (`packageifo is null`, as reported by the user), migration to SDK 58, and a physical-device UI smoke test on Android 15/API 35 with Expo Go 58.0.5. Home, Search, hotel filtering (8 results to 1), property detail, Wishlist save/removal, Bookings, and Profile rendered; the app process stayed alive with zero fatal or React Native JS error traces. Metro emitted an `ImageBackground` deprecation warning and an offline manifest-asset warning, but local icons/images rendered. This run used demo data and did not verify backend API integration on the phone. `expo-doctor` remains unverified because npm registry DNS returned `ENOTFOUND`; `expo install --check` used the local SDK dependency map.
