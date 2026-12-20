# TripSphere — Assessment Traceability Report (Project 11, 15 × 100 = 1500)

Handbook: **original handbook v1.0 (Orion LMS, 12 pages) provided by the user
on 2026-12-20 and verified against this report.** Summary:
`docs/HANDBOOK_SUMMARY.md`. Scoring per assessment: functional 30,
architecture 25, code quality 15, testing/error handling 15,
documentation/demo 15.

Status legend — used honestly, never upgraded without evidence:

- **Implemented locally** — code exists in this repo; run evidence is captured
  in `docs/TEST_RESULTS.md` (filled by the coordinator from actual runs).
- **Authored, not executed** — files exist but have never run (no Docker /
  GitHub auth in the authoring VM).
- **Pending blocker** — needs something only the user can provide
  (GitHub/hosting accounts, approvals).

| # | Assessment (handbook scope) | Source in repo | Docs | Automated tests + captured run | Evidence type | Honest status |
|---|---|---|---|---|---|---|
| 01 | Travel frontend — destination search, filters, property details, room selection, date picker, booking checkout, traveler account, property manager portal | `apps/web/` | `docs/DEMO_SCRIPT.md`, `docs/VIVA_GUIDE.md` | Web unit/component tests via CI `web` job; Playwright journeys `tests/e2e/` (authored, not executed) | Screenshots/recording (coordinator captures), live URL pending hosting | Implemented locally (web builder); screenshots + live URL pending |
| 02 | Booking backend APIs — search, availability, inventory hold, reservation, payment, cancellation, refund, itinerary endpoints | `apps/api/` | `docs/openapi.yaml`, Postman collection | API tests via CI `api` job (Postgres+Redis services); captured run in `docs/TEST_RESULTS.md` | API collection, logs | Implemented locally (API builder) |
| 03 | Reservation database — properties, room types, date-based inventory, rate plans, reservations, guests, payment references, holds, cancellation policies | `packages/database/` (Prisma), `infra/docker/postgres/init/` (`btree_gist` exclusion support) | `docs/openapi.yaml` schemas | Migration-verification CI job (fresh DB); concurrency tests in API suite | Logs, schema/migration files | Implemented locally; migration CI authored, hosted run pending push |
| 04 | Booking security — booking ownership, secure traveler data, property staff permissions, payment status verification, safe booking-reference access | `apps/api/` (auth/RBAC, masking), webhook HMAC | `docs/SECURITY.md` | Auth/RBAC + webhook-signature tests in API suite | API collection (403/masking examples), logs | Implemented locally (API builder) |
| 05 | Python pricing engine — seasonal rates, occupancy pricing, discounts, taxes, cancellation fees, explicit currency precision, configurable rules; sample I/O, validation, benchmark | `services/pricing/` | Pricing rules in `CONTRACT.md` + `docs/openapi.yaml` (`/quotes`) | `pytest` via CI `python` matrix (pricing); sample I/O + benchmark captured by service builder in `docs/TEST_RESULTS.md` | Logs, sample I/O | Implemented locally (Python builder); benchmark evidence to be captured, not invented here |
| 06 | FastAPI search/recommendation — availability aggregation, property search, ranking, destination analytics, documented ranking assumptions; sample I/O, benchmark | `services/search/` | Ranking assumptions documented by service builder; `/properties` contract in OpenAPI | `pytest` via CI `python` matrix (search) | Logs, sample I/O | Implemented locally (Python builder); benchmark evidence to be captured |
| 07 | Reservation consistency engine — inventory locking/holds, expiry, booking confirmation, cancellation, concurrent reservation protection, database-safe techniques | `apps/api/` + worker, `packages/database/`, exclusion constraint (`btree_gist`) | `docs/INCIDENT_REPORTS.md` #1–2, `docs/VIVA_GUIDE.md` | Concurrency tests (parallel holds on last room) in API suite with real Postgres/Redis; hold-expiry tests | Logs, captured test run | Implemented locally; capstone invariant — see below |
| 08 | Travel integrations — payment sandbox, maps/geocoding, email, hotel inventory mock/API; callback validation, provider reconciliation | `apps/api/` (sandbox payments + webhook), mock providers | `docs/SECURITY.md`, OpenAPI `/payments/webhook` | Webhook dedup/signature/mismatch tests in API suite | API collection, logs | Sandbox/mock implemented locally; **no real provider accounts** — mocks must be labelled as mocks in demo/viva |
| 09 | Docker travel stack — frontend, booking API, pricing/search services, PostgreSQL, Redis, workers, health checks, persistent data | `docker-compose.yml`, `infra/docker/`, per-app Dockerfiles (other builders) | `infra/docker/README.md` | CI `docker-build` job + `docker compose config` validation | Logs (first real `up` on user laptop/CI) | **Authored, not executed** — no Docker in authoring VM; Dockerfiles were still missing at builder-D check time |
| 10 | Git collaboration — feature branches, reviewed booking-state changes, protected branches, semantic commits, release tags | `.github/CODEOWNERS`, PR/issue templates | This report; PR template checklist | n/a (process evidence) | Git history, PR reviews, tags | **Local only; pending blocker** — protected branches + reviews need GitHub auth; no approval has been fabricated |
| 11 | Travel CI/CD — unit/integration/concurrency/e2e tests, security scans, image builds, staging, release approvals | `.github/workflows/ci.yml` | `docs/DEPLOYMENT.md` (staging approval via GitHub Environment) | The workflow itself; Playwright job manual + continue-on-error until first green run | CI run logs (after push) | **Authored; hosted evidence pending push** — never executed on GitHub yet |
| 12 | Reservation testing — overlapping dates, timezone boundaries, expired holds, payment failures, cancellations, duplicate callbacks, inventory consistency | `apps/api/` tests, `services/*/tests`, `tests/e2e/` | `docs/TEST_RESULTS.md` (coordinator fills actual runs) | API + Python suites in CI; E2E authored only | Captured test runs, logs | Implemented locally for unit/integration/concurrency; E2E authored, not executed |
| 13 | Travel API documentation — search, availability, hold, reservation, payment, cancellation, refund, property inventory contracts (OpenAPI + Postman) | `docs/openapi.yaml` (43 paths / 46 operations), `docs/TripSphere.postman_collection.json` (50 requests) | This report | YAML/JSON parse validation performed at authoring (see `docs/TEST_RESULTS.md` note) | API collection | Implemented locally and parse-validated; not yet exercised against a running API by builder D |
| 14 | Travel production deployment — public booking UI + property portal, HTTPS, private DB access, monitoring, backups, environment separation | `docker-compose.yml`, `.env.example`, CI `staging` job | `docs/DEPLOYMENT.md` (₹0 plan) | Health/readiness endpoints; backup/restore procedure documented | Live URL (pending), logs | **Pending blocker** — ₹0 plan written; **incomplete until user provides GitHub/hosting accounts**; no accounts created, no URL claimed |
| 15 | Travel incident simulation — double booking, stale inventory, payment mismatch, cancellation failure, provider outage; RCA + regression tests | `docs/INCIDENT_REPORTS.md` | `docs/INCIDENT_REPORTS.md`, `docs/VIVA_GUIDE.md` | Regression tests mapped per incident (local automated vs pending live exercise, marked per report) | Incident reports, logs (only real ones) | Reports authored; local test coverage as marked; **live exercises pending** a running stack — no logs/metrics fabricated |

## Capstone invariants

1. **Two users must not reserve the same room for overlapping dates** —
   enforced by hold/reservation transactions plus a PostgreSQL exclusion
   constraint (`room_type_id WITH =`, `daterange(check_in, check_out, '[)')
   WITH &&`, needs `btree_gist` — see `infra/docker/postgres/init/`).
   Evidence: concurrency tests in the API suite (parallel holds, exactly one
   winner). Status: implemented locally; captured run in `TEST_RESULTS.md`.
2. **Expired holds release inventory** — hold TTL (`HOLD_TTL_SECONDS`,
   default 600), worker expiry job, availability recomputed per night.
   Evidence: hold-expiry tests. Status: implemented locally.
3. **Payment failure must not leave a confirmed booking** — reservation only
   transitions `PENDING_PAYMENT → CONFIRMED` on verified payment success
   (sandbox result or HMAC-signed, deduplicated webhook with amount check).
   Evidence: payment-failure + duplicate-callback tests. Status: implemented
   locally.

## Viva / live-review prep (handbook §11)

- **Explain the architecture:** web 3100 → API 4100 → pricing 5401 /
  search 5402 → PostgreSQL 5433 + Redis 6380 + BullMQ worker; isolated
  compose networks (`edge`/`app`/`data`); why pricing is a pure calculator
  with no DB access and search aggregates availability.
- **Trace browser → DB:** search (`GET /properties`) → quote (`POST /quotes`,
  no inventory held) → hold (`POST /holds`, Idempotency-Key, TTL, exclusion
  constraint) → reservation (`PENDING_PAYMENT`) → sandbox payment →
  `CONFIRMED` → notifications/audit; cancellation fee tiers and refund
  idempotency on the way back out. Full script: `docs/DEMO_SCRIPT.md`,
  Q&A: `docs/VIVA_GUIDE.md`.
- **Mocks vs completed features — say it plainly:** completed = search,
  pricing rules, holds/concurrency, reservation state machine, RBAC,
  sandbox payment flow with signed webhooks, manager/support/admin portals,
  Docker/CI definitions. Mocks/stand-ins = sandbox card payments (no real
  money), mock maps/geocoding/email/hotel-inventory providers, synthetic
  seed data (12 destinations, 40 properties, demo accounts
  `traveler@tripsphere.demo` / `manager@tripsphere.demo` /
  `support@tripsphere.demo` / `admin@tripsphere.demo`, password `Demo@1234`).
  Not yet real = hosted deployment, GitHub branch protection/reviews,
  executed CI/E2E evidence — all blocked on user-provided accounts, none
  fabricated.
