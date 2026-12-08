# StayFinder mock price providers

The two Spring Boot applications simulate independent Booking.com and Agoda quote APIs. They keep no secrets or
database state; prices are deterministic demo quotes derived from the StayFinder room rate sent in each request.

## Ports

- Booking.com mock: `http://localhost:8091`
- Agoda mock: `http://localhost:8092`

The ports avoid Expo's usual development ports. Override either service with its local `SERVER_PORT` variable.

## Run

From `MockServers/`:

```powershell
.\mvnw.cmd -pl booking spring-boot:run
.\mvnw.cmd -pl agoda spring-boot:run
```

Run the commands in separate terminals. Health endpoints are available at `/actuator/health`.

## Quote contract

Both providers accept `POST /api/v1/quotes` with the same contract:

```json
{
  "accommodationId": "11111111-1111-1111-1111-111111111111",
  "roomId": "22222222-2222-2222-2222-222222222222",
  "accommodationName": "Villa Azure",
  "roomName": "Deluxe Ocean View",
  "referencePricePerNight": 1000000,
  "checkIn": "2027-01-10",
  "checkOut": "2027-01-13",
  "rooms": 1,
  "guests": 2,
  "currency": "VND"
}
```

The response preserves the StayFinder accommodation and room IDs so the aggregator can reject a quote for a
different room. Booking and Agoda apply different demo rates, fees, availability and refund policies.

## Configuration

Copy `.env.example` to `.env` only for local overrides. Real `.env` files are intentionally ignored and must not
be committed.
