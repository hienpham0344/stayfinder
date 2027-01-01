# StayFinder mock price providers

The two Spring Boot applications simulate independent Booking.com and Agoda quote APIs for StayFinder's live price comparison aggregator (`GET /api/accommodations/{accommodationId}/price-comparison`). They keep no secrets or database state; prices are deterministic demo quotes derived from the StayFinder room rate sent in each request.

## Ports

- Booking.com mock: `http://localhost:8091`
- Agoda mock: `http://localhost:8092`

The ports avoid Expo's development ports and match the defaults in `Backend/src/main/resources/application.yaml` (`BOOKING_API_BASE_URL` / `BOOKING_MOCK_BASE_URL` and `AGODA_API_BASE_URL` / `AGODA_MOCK_BASE_URL`). Override either service locally with `SERVER_PORT`.

## Run

When using the one-command launcher from the repository root (`bash dev.sh`), both mock servers are built and started automatically on `127.0.0.1:8091` and `127.0.0.1:8092`.

To run them manually alongside a standalone Backend instance, run from `MockServers/` in separate terminals:

```bash
./mvnw -pl booking spring-boot:run
./mvnw -pl agoda spring-boot:run
```

> On Windows PowerShell, use `.\mvnw.cmd -pl booking spring-boot:run` and `.\mvnw.cmd -pl agoda spring-boot:run`. `MockServers/mvnw` is tracked with executable permissions (`100755`) and `.gitattributes` enforces LF line endings across platforms.

Health endpoints are available at `http://localhost:8091/actuator/health` and `http://localhost:8092/actuator/health`. To run unit and controller tests for both modules:

```bash
./mvnw test
```

## Quote contract

Both providers accept `POST /api/v1/quotes` with the same JSON contract:

```json
{
  "accommodationId": "11111111-1111-1111-1111-111111111111",
  "roomId": "22222222-2222-2222-2222-222222222222",
  "accommodationName": "Azure Villa · Demo",
  "roomName": "Deluxe Ocean 101",
  "referencePricePerNight": 1200000,
  "checkIn": "2027-01-10",
  "checkOut": "2027-01-13",
  "rooms": 1,
  "guests": 2,
  "currency": "VND"
}
```

Validation and response behavior:

- `checkOut` must be strictly after `checkIn` with a stay length between `1` and `365` nights (`HTTP 400` on invalid date ranges).
- `referencePricePerNight >= 1`, `rooms > 0`, `guests > 0`, and `currency` must be `"VND"` (StayFinder's Backend aggregator enforces `rooms = 1` to match single-room booking totals).
- Responses echo `accommodationId` and `roomId` so the Backend aggregator can reject mismatched room quotes, compute deterministic SHA-256 market variance over `accommodationId:roomId:checkIn:checkOut` (base nightly factor `0.86x..1.14x` plus realistic taxes/fees, availability `1..6`, and mixed `refundable` policies so StayFinder, Booking.com, and Agoda each win across different rooms/dates), derive non-colliding SHA-256 8-hex external hotel/room IDs, and return property/room deep-link URLs on `https://www.booking.com/...` and `https://www.agoda.com/...`.

## Configuration

For module-specific local port overrides, copy `booking/.env.example` to `booking/.env` or `agoda/.env.example` to `agoda/.env` (or export `SERVER_PORT`). Real `.env` files are gitignored and must not be committed.
