# TripSphere Architecture

## System overview
```mermaid
flowchart LR
  Browser -->|HTTPS| Web[Next.js web :3100]
  Web -->|REST /api/v1 JWT| API[Express booking API :4100]
  API -->|authoritative| PG[(PostgreSQL :5433)]
  API -->|jobs/outbox| Redis[(Redis/BullMQ :6380)]
  Worker[Worker] --> Redis
  Worker --> PG
  API -->|quote| Pricing[Python pricing :5401]
  API -->|rank/search| Search[FastAPI search :5402]
  Pay[Sandbox payment + signed webhooks] --> API
```

## Booking sequence (capstone path)
```mermaid
sequenceDiagram
  participant T as Traveler (web)
  participant A as Express API
  participant DB as PostgreSQL / demo store
  T->>A: POST /holds (Idempotency-Key)
  A->>DB: lock roomType+nights (deterministic sorted order)
  DB-->>A: capacity ok, hold created (TTL 600s)
  T->>A: POST /reservations {holdId, guest}
  T->>A: POST /payments {simulate success}
  A->>DB: confirm reservation, convert hold→nights
  Note over A,DB: expired hold → lazy release on any access;<br/>late payment → compensation refund, never oversell
  T->>A: POST /reservations/:id/cancel
  A->>DB: fee calc, restore inventory, idempotent refund
```

## Data model (ER, core)
```mermaid
erDiagram
  ORGANIZATION ||--o{ PROPERTY : owns
  DESTINATION ||--o{ PROPERTY : contains
  PROPERTY ||--o{ ROOM_TYPE : has
  ROOM_TYPE ||--o{ PHYSICAL_ROOM : has
  ROOM_TYPE ||--o{ INVENTORY_NIGHT : "date-based"
  ROOM_TYPE ||--o{ RATE_PLAN : priced_by
  USER ||--o{ RESERVATION : books
  RESERVATION ||--o{ RESERVATION_NIGHT : occupies
  RESERVATION ||--o{ PAYMENT_ATTEMPT : paid_by
  RESERVATION ||--o| CANCELLATION : may_have
  CANCELLATION ||--o{ REFUND : issues
  HOLD ||--o{ HOLD_NIGHT : reserves
  PROPERTY ||--o{ REVIEW : has
  USER ||--o{ SUPPORT_CASE : opens
```
Full schema: `packages/database/prisma/schema.prisma` (39 models). Money is `Decimal` + explicit currency; hotel nights are property-local dates, system events UTC timestamps.

## Reservation consistency (the capstone)
- **Half-open nights** `[checkIn, checkOut)`: checkout night is free; adjacent stays never conflict.
- **Physical rooms:** PostgreSQL exclusion constraint (`btree_gist`): `EXCLUDE USING gist (room_id WITH =, daterange(check_in, check_out, '[)') WITH &&) WHERE (status IN active)` — database itself rejects overlapping active occupancy.
- **Pooled room-type inventory:** transactional capacity check across every requested night with deterministic sorted row-lock ordering (deadlock-free), never negative, never oversold.
- **Demo-data mode** (no `DATABASE_URL`, e.g. build VM without Docker/Postgres): the same rules run in an in-memory store with a keyed async mutex using identical sorted lock keys — verified by the 10-concurrent-last-room test (exactly 1 succeeds). This is a labeled trade-off, not a silent substitution: PostgreSQL remains authoritative in the Docker/deployment path, and the Prisma repository wiring is the main remaining backend task.
- **Holds** expire after `HOLD_TTL_SECONDS` (default 600) and release lazily on every access, so expiry works even if the worker is down. Concurrent expiry vs confirmation is serialized by the same locks.
- **State machines** for hold/reservation/payment/refund reject invalid transitions (409). Idempotency keys on hold/reserve/pay/cancel/refund; webhook HMAC + `eventId` dedup; payment arriving after release triggers an idempotent compensation refund instead of overselling.
- **Outbox + BullMQ:** confirmation/cancellation notifications, reconciliation, refund processing; bounded retries with backoff, idempotent handlers. Without Redis, an interval outbox processor fallback runs in-process.

## Pricing (rules v1, versioned snapshots)
Weekend Fri/Sat +15%, seasonal Dec/Jan +25% & Apr–Jun +10%, occupancy >70% +12% (multiplicative), extra guest ₹800/night, extra bed ₹1000/night, promo TRIP10 10% capped ₹3000, GST 12%, service fee 5%. Python engine uses `Decimal` only (`ROUND_HALF_UP` to paise, float input rejected); API mirror uses integer paise. Confirmed reservations keep their quote snapshot — never silently repriced.

## Search ranking (explainable)
Weights (configurable, normalised): price .35, rating .30, popularity .15, amenities .10, availability .10. Every result carries `score`, `scoreComponents` and human-readable `reasons`. Search service is read-only — it never mutates inventory; Express owns booking/authorization. Service-to-service auth via `X-Service-Token`.

## Security
Scrypt password hashing; short-lived JWT access (15m) + rotating hashed refresh tokens with reuse detection/family revocation; session revocation; RBAC + property-level authorization + booking ownership; support PII masking; CORS allowlist; rate limiting; zod validation; request IDs; safe errors; audit log. Sandbox payments only — no real card data ever.
