# StayFinder Backend

Java 21 / Spring Boot / PostgreSQL 16 REST API for `CUSTOMER`, `PARTNER`, and `ADMIN`. Public responses use `ApiResponse<T>` envelopes, all monetary values are whole VND (`BigDecimal`), schema state is tracked across **12 versioned SQL migrations (`000`–`011`)** verified by SHA-256 (`src/main/resources/db/migrations.sha256`), and the checked-in contract covers **84 OpenAPI paths / 97 operations** (`docs/openapi.yaml`).

- **`CUSTOMER`**: Local authentication/profile/password/logout (`auth_version` session revocation), filtered & sorted catalog, honest OTA price comparison (`SANDBOX` / `LIVE` `dataMode` with numerical `bestValue`), wishlist, single-room booking with `expectedTotalPrice` lock, pre-check-in `CONFIRMED` cancellation (`today < checkIn`), VietQR metadata & HMAC-signed SePay payment intake, verified completed-stay reviews, loyalty reward vouchers, and recency-weighted heuristic recommendations (excluding already booked/favorited stays).
- **`PARTNER`**: Application & demoted re-application workflow, owned properties/rooms/prices/amenities/GPS coordinates/images, mandatory moderation resubmission on edits, per-user-capped promotions (`stayfinder.promotion.max-per-user=1`), bounded completion deferral (`+24h` cap), review replies, and owned booking/payment/statistics queries.
- **`ADMIN`**: Account role/lock management with last-admin protection and immediate disabled-partner catalog/booking hiding, property/room/review moderation, reward catalog administration, and a 5-domain finance & operations API (bookings/payments, payment anomalies, manual refund ledger transitioning payments to `REFUNDED`, incoming transfer & reconciliation runs, immutable audit logs, and quarantined job requeue).

For environment configuration (including Supabase Supavisor `:6543` `&prepareThreshold=0`), `000`–`011` migration safety (`--record-only --baseline-up-to <prefix>`), cache TTLs (`30s` detail / `60s` metadata), SePay webhook rules, and benchmark reproduction, see the [operations guide](docs/OPERATIONS.md).

- [OpenAPI contract (`84` paths / `97` operations)](docs/openapi.yaml)
- [Architecture, security, and verification audit](BACKEND_AUDIT.md)
- [Synthetic benchmark fixture](db/fixtures/benchmark.sql)

From `Backend/`, run `bash ./mvnw test` for unit/HTTP slice tests; run `bash scripts/test-database.sh` to provision migrations `000`–`011` into an isolated local `stayfinder_test` database (hard-guarded against non-local hosts and non-test DB names) and execute the full **333-test** unit + PostgreSQL 16 integration & concurrency race suite. Run `python3 scripts/test-migrations.py` (`11/11` tests) to verify migration replay, checksum drift detection, and preflight audits.

OAuth, email/password reset, automated bank payout disbursement APIs (beyond the Admin-verified refund ledger), multi-room orders (`quantity > 1`), distributed Redis caching, and external ML/AI services remain outside academic scope. See the [thesis defense guide](../DEMO.md) for full-stack 3-role walkthroughs.
