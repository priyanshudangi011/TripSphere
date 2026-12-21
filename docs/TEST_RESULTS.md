# Test results

Runs captured on 2026-12-21 (IST). Local stack ran in Docker Desktop with PostgreSQL 16, Redis 7, Node 22, and Python 3.12. The local Chromium journeys used the full stack through the same-origin Next.js proxy.

| Check | Measured result |
| --- | --- |
| Vitest HTTP/API suite | 17 passed |
| PostgreSQL capstone suite | 5 passed. Two independent Prisma API instances and PostgreSQL room-assignment constraints |
| Python Decimal pricing | 49 passed. One Starlette TestClient deprecation warning |
| Python FastAPI search | 15 passed. One Starlette TestClient deprecation warning |
| Chromium Playwright | 6 passed in 9.4 seconds. Desktop booking, failed payment retry, cancellation, four roles and mobile homepage |
| Newman | 50 requests and 50 status assertions passed, including expected callback and state-transition rejection |
| Compose | Web, API, pricing, search, PostgreSQL, Redis and worker healthy. Migration and seed exited 0 |
| Public HTTPS | Homepage and PostgreSQL API returned HTTP 200. Private traveler login worked. Default admin credentials returned 401 |
| Backup and restore | AES-GCM encrypted dump restored to a fresh database. Runtime record and physical assignment counts and checksums matched |

The PostgreSQL run asserted one winner among ten attempts, nine HTTP 409 responses, overlap rejection by the database, successful adjacent stays, lazy expiry, unconfirmed failed payment, rejected payment mismatch, late callback refund deduplication, concurrent cancellation and payment, persistence across a newly created API instance, and idempotent outbox processing across worker instances.

The [Chromium screenshots](evidence/screenshots) and [incident drill output](evidence/incident-drills.txt) are checked in. [Hosted CI history](https://github.com/priyanshudangi011/TripSphere/actions) records workflow outcomes.

## Reproduce

```sh
docker compose up --build -d --wait
npm ci --prefix tests
cd tests
npx playwright install chromium
npm run test:e2e
```

For PostgreSQL tests provision a fresh database, apply both Prisma migrations and set `TRIPSPHERE_TEST_DATABASE_URL` to that database. Run the API suite with `npm test --prefix apps/api`. Do not point these tests at a shared evaluator database.

```sh
npx --yes newman run docs/TripSphere.postman_collection.json --env-var baseUrl=http://127.0.0.1:3100/api/v1
```

The original 2026-12-20 demo-mode HTTP smoke trace remains in [integration-run.txt](evidence/integration-run.txt).
