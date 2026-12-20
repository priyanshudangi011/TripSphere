# TripSphere API (apps/api)

Express + TypeScript API implementing every endpoint in `../../CONTRACT.md`
under `http://localhost:4100/api/v1`, with the shared envelope
`{ success, data, meta: { requestId, page, total } }` and `x-request-id` echo.

## Run

```bash
cd packages/shared && npm install && npm run build   # @tripsphere/shared
cd apps/api && npm install
npm run build && npm start        # port 4100 (PORT env overrides)
npm test                          # Vitest + Supertest
npm run typecheck
npm run worker                    # BullMQ if REDIS_URL, else interval outbox fallback
```

Demo accounts (synthetic, password `Demo@1234`): `traveler@`, `manager@`
(assigned prop-01..prop-08), `support@`, `admin@tripsphere.demo`.

## Modes — honest status

- **Synthetic demo-data mode (default, `DATABASE_URL` unset):** in-memory
  store seeded with 12 destinations, 40 properties (INR, Unsplash images),
  2–3 room types each, per-night inventory (past 30 + next 120 days),
  historical reservations, support cases, notifications and audit log.
  All data is synthetic and labeled as such in responses (`synthetic: true`).
- **`DATABASE_URL` set:** the API logs that the Postgres/Prisma path is
  configured, **but the demo store remains the runtime fallback in this
  build** — the full Prisma runtime repository layer is not wired yet.
  Schema, migration and seed live in `packages/database` ready for it.
  This is a deliberate, documented limitation, not silent faking.
- **`REDIS_URL` set:** `src/worker.ts` lazily imports BullMQ + ioredis.
  Unset: interval-based transactional-outbox processor. In demo mode the
  API/worker hold separate in-memory stores, so cross-process outbox
  delivery needs the Postgres path; the API can also drain its outbox via
  `POST /admin/jobs/process-outbox`. Hold expiry never depends on the
  worker (lazy expiry on every request).

## Consistency capstone

- Async keyed mutex with **deterministic sorted lock keys** per
  `roomTypeId|night` (deadlock-free multi-night allocation).
- **Half-open nights** `[checkIn, checkOut)`; checkout night is not occupied,
  adjacent stays never conflict.
- Holds with TTL (`HOLD_TTL_SECONDS`, default 600) + **lazy expiry release
  on every access**; pending reservations expire at the hold deadline.
- Pooled capacity `available = total - held - booked` never negative/oversold.
- **Idempotency-Key** store for holds/reservations/payments/cancel/refund:
  replay returns the original response; same key + different body → 409.
- Payment webhook: HMAC-SHA256 verify (`x-sandbox-signature`, secret
  `WEBHOOK_SECRET`, default `sandbox-webhook-secret`) + `eventId` dedup.
- Duplicate payment/refund protection; **payment after hold/reservation
  expiry or cancellation → compensation refund record, no confirmation,
  no oversell**.
- State machines (hold/reservation/payment/refund) reject invalid transitions.
- Transactional outbox array in store; idempotent handlers, bounded retries
  (3) with exponential backoff.

## Security

scrypt password hashing; JWT HS256 access tokens (15m, crypto HMAC);
rotating hashed refresh tokens with **reuse detection + family revocation**;
logout revokes access-token `jti` and refresh family; RBAC + property-level
authorization for managers + booking ownership; support views mask guest
email/phone; in-memory rate limiting; CORS allowlist (`CORS_ORIGINS`,
default localhost:3100); zod validation; safe errors (no stacks leaked).

## Pricing v1

Implemented in `@tripsphere/shared` (integer paise): weekend +15%,
seasonal Dec/Jan +25% & Apr–Jun +10%, occupancy >70% +12%, extra guest
beyond 2/room +₹800/night, promo `TRIP10` 10% capped ₹3,000, GST 12%,
service fee 5%. Cancellation >7d free, 3–7d 25%, 1–3d 50%, <1d 100% of
room total with taxes/fees refunded proportionally.
