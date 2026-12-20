# TripSphere Database (packages/database)

PostgreSQL (port 5433 per CONTRACT.md) via Prisma. Money is
`Decimal(12,2)` + `currency CHAR(3)` (INR) everywhere; stay nights are
half-open `[checkIn, checkOut)`.

## Contents

- `prisma/schema.prisma` — normalized models: organizations, users, roles +
  user_roles, sessions (hashed rotating refresh tokens), destinations,
  properties, amenities + property_amenities, property_images,
  staff_memberships, room_types, physical_rooms + physical_room_allocations,
  date_inventory, rate_plans, seasonal_rules, promotions, holds + hold_nights,
  reservations + reservation_nights, guests, payment_attempts,
  webhook_events, cancellation_policies, cancellations, refunds, itineraries
  + items, wishlists + items, reviews, support_cases, notifications,
  audit_logs, idempotency_keys, outbox_events, job_executions.
- `prisma/migrations/0001_init/migration.sql` — hand-written SQL: all tables,
  enums, unique/index constraints, FKs, capacity/date/rating CHECKs,
  `CREATE EXTENSION btree_gist`, and the capstone exclusion constraint:

  ```sql
  ALTER TABLE "physical_room_allocations"
    ADD CONSTRAINT "physical_room_no_overlap"
    EXCLUDE USING gist (
      "physicalRoomId" WITH =,
      daterange("checkIn", "checkOut", '[)') WITH &&
    ) WHERE ("status" IN ('ACTIVE', 'CONFIRMED', 'CHECKED_IN'));
  ```

  Half-open `'[)'` means checkout day = next check-in day is allowed, while
  any overlapping active allocation for the same physical room is rejected
  by Postgres itself, even if application locking has a bug.
- `prisma/seed.ts` — idempotent upserts: 12 destinations, 40 properties
  (prop-01..prop-40), 2–3 room types each, demo users/roles (manager
  assigned prop-01..08), TRIP10 promotion, standard cancellation policy.
  All seed data is synthetic.

## Usage (when Postgres is available)

```bash
export DATABASE_URL="postgresql://tripsphere:tripsphere@localhost:5433/tripsphere"
npm install
npx prisma migrate deploy   # or: psql "$DATABASE_URL" -f prisma/migrations/0001_init/migration.sql
npm run seed
```

## Service ownership & concurrency decisions

- **API (apps/api)** owns writes to holds/reservations/payments/refunds and
  inventory counters. In the Postgres runtime path it must, per booking
  transaction: lock `date_inventory` rows `SELECT ... FOR UPDATE` in
  deterministic sorted `(roomTypeId, date)` order (same order as the demo
  mode keyed mutex), re-check `held + booked + rooms <= total`, then update
  counters + hold/reservation nights + outbox row in one transaction.
- **Pooled inventory** (`date_inventory.held/booked/total`, CHECK
  `held + booked <= total`) is the primary capacity guard;
  **physical-room allocations + EXCLUDE constraint** are defense-in-depth
  once rooms are assigned.
- **Worker** owns outbox delivery: claim `PENDING` rows with
  `FOR UPDATE SKIP LOCKED`, idempotent handlers keyed by
  `notifications.sourceEventId` (unique), bounded retries with backoff,
  `job_executions` audit. BullMQ/Redis (6380) is the queue when configured;
  the outbox table remains the source of truth.
- **Idempotency**: `idempotency_keys(scope, key)` unique; store the original
  response and replay it. Webhooks dedup on `webhook_events.eventId` unique;
  payments dedup on `payment_attempts.providerRef` unique.
- **Expiry**: lazy expiry in the API (correctness) + worker sweep
  (housekeeping) using `holds(status, expiresAt)` index.
- Pricing/search services are read-only consumers; they never write inventory.

## Honest status

No Docker/Postgres/Redis in the build VM, so the migration and seed were
**not executed against a live Postgres** here, and `prisma validate` could
not download its engine in the VM (network reset). The schema/SQL were
reviewed by hand; run `npx prisma validate && npx prisma migrate deploy`
where Postgres + network are available. The API runs in clearly-labeled
synthetic demo-data mode until the Prisma runtime layer is wired
(see `apps/api/README.md`).
