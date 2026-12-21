# Orion LMS assessment traceability

Project 11, TripSphere. Compared with the full Handbook v1.0 supplied in the task conversation. These statuses describe evidence rather than award an evaluator score.

| # | Assessment | Evidence and remaining scope |
| --- | --- | --- |
| 01 | Travel frontend | Live Chromium booking, failed payment retry, cancellation, four role workspaces and mobile homepage. Some secondary dashboard controls still use synthetic or browser-local state. |
| 02 | Booking backend APIs | 17 HTTP/API tests, five PostgreSQL tests, public health and evaluator login, 50 Postman assertions. |
| 03 | Reservation database | Two Prisma migrations, synthetic seed, persistent runtime records and PostgreSQL date exclusion constraint. The initial normalized schema is preserved. The runtime uses JSONB domain records with relational room assignments and an advisory lock. |
| 04 | Booking security | Ownership, role and property scope, masked support data, refresh rotation, verified callbacks, private evaluator credentials. Dependency audit findings are tracked in GitHub Actions. |
| 05 | Python pricing engine | Decimal pricing supplies authoritative quote and hold snapshots. 49 pytest checks, sample I/O and pricing benchmark. |
| 06 | FastAPI search and recommendations | Live API passes persisted inventory and rates for search ranking. 15 pytest checks. Standalone budget recommendations and analytics still use the synthetic default read model unless a dynamic payload route is used. |
| 07 | Reservation consistency | Real PostgreSQL race, overlap constraint, adjacent stays, expiry, payment mismatch, late refund, duplicate callbacks and cancellation race tests. |
| 08 | Travel integrations | Sandbox payments and callback verification plus Python service calls. Maps are illustrative, notifications are in-app, and real email/geocoding and hotel-provider reconciliation remain unverified. |
| 09 | Docker travel stack | Full stack built and verified healthy, successful migration/seed, isolated volumes and private data network. |
| 10 | Git collaboration | Independent public repository, meaningful commits and local feature branches. Independent human review and branch protection evidence remain open. |
| 11 | Travel CI/CD | Hosted booking and Python jobs passed in the first published run. Subsequent workflow outcomes are linked from Test Results. Staging smoke workflow needs a configured staging URL and environment. |
| 12 | Reservation testing | 22 API and PostgreSQL tests, 64 Python tests, six Chromium journeys, and Newman coverage. Dedicated React Testing Library component tests remain open. |
| 13 | Travel API documentation | OpenAPI specification and runnable Postman collection, 50 assertions against the real API. |
| 14 | Travel production deployment | Verified temporary HTTPS demo, private data network, separate credentials, encrypted backup and matching restore. Permanent free hosting and managed monitoring remain open. |
| 15 | Travel incident simulation | Captured pricing and worker interruptions, stale inventory, cancellation rollback, and database race and payment mismatch regressions. |

See the [architecture](../ARCHITECTURE.md), [test results](TEST_RESULTS.md), [deployment](DEPLOYMENT.md), [incident reports](INCIDENT_REPORTS.md) and [actual Chromium screenshots](evidence/screenshots).
