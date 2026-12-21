# TripSphere booking API

The Express API implements the `/api/v1` booking, traveler, manager, support, and platform administrator routes. For the full working stack, run `docker compose up --build -d --wait` from the repository root. Compose applies migrations and the runtime seed before starting the API.

## Persistence and process roles

The executable API uses Prisma/PostgreSQL whenever `DATABASE_URL` is configured. The API checks that the database is reachable and seeded before listening. Production requires PostgreSQL and explicit signing secrets. Development without a database retains an explicitly labeled synthetic in-memory mode for unit tests and standalone API demonstrations.

The worker processes the persistent outbox with BullMQ when `REDIS_URL` is configured, or polls PostgreSQL otherwise. Lazy expiry is part of the same request transaction, so it remains safe without Redis or the worker. Payments use the authoritative quote snapshot stored with the reservation. The sandbox HMAC webhook verifies provider status, reservation reference, currency and amount before confirming or compensating a payment.

## Local development scripts

```sh
npm ci --prefix packages/shared
npm run --prefix packages/shared build
npm ci --prefix packages/database
npm run --prefix packages/database generate
npm ci --prefix apps/api
npm run --prefix apps/api build
npm test --prefix apps/api
```

A PostgreSQL run additionally requires a fresh test database and both migrations. Set `TRIPSPHERE_TEST_DATABASE_URL` for the PostgreSQL suite. With a development PostgreSQL database configured in `DATABASE_URL`, apply `npm run --prefix packages/database migrate` and run `node apps/api/dist/seed.js` before `npm start --prefix apps/api`.

See [architecture](../../ARCHITECTURE.md), [OpenAPI](../../docs/openapi.yaml) and [test results](../../docs/TEST_RESULTS.md).
