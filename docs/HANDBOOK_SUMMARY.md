# TripSphere — Handbook Summary (Project 11, Orion LMS, Handbook v1.0)

> Source: original 12-page handbook provided by the user on 2026-12-20.
> This is a working summary for the team, not a copy of the handbook.
> Where this summary and the handbook disagree, the handbook wins.

## Project shape

TripSphere is a travel search, hotel inventory and reservation platform:
traveler-facing search/booking, a property-manager portal, support tooling
and platform administration, backed by a booking API, a Python pricing
engine, a FastAPI search/recommendation service, PostgreSQL and Redis.

## Scoring

- **15 mandatory assessments × 100 points = 1500 points.**
- Every assessment is scored on the same rubric:
  | Criterion | Points |
  |---|---:|
  | Functional correctness | 30 |
  | Architecture & design | 25 |
  | Code quality | 15 |
  | Testing & error handling | 15 |
  | Documentation & demo | 15 |
  | **Total per assessment** | **100** |

Practical consequence: working features alone earn at most ~30% per
assessment. Architecture write-ups, tests with captured runs, and a clean
demo are worth as much as the code — budget time accordingly.

## The 15 assessments (exact titles/scope)

1. Travel frontend
2. Booking backend APIs
3. Reservation database
4. Booking security
5. Python pricing engine
6. FastAPI search/recommendation
7. Reservation consistency engine
8. Travel integrations
9. Docker travel stack
10. Git collaboration
11. Travel CI/CD
12. Reservation testing
13. Travel API documentation
14. Travel production deployment
15. Travel incident simulation

Full per-assessment scope, repo locations and honest status live in
`docs/ASSESSMENT_TRACEABILITY_REPORT.md`.

## Capstone invariants (must demonstrably hold)

- Two users must not be able to reserve the same room for overlapping dates.
- Expired holds release their inventory back to sale.
- A payment failure must never leave a confirmed booking behind.

## Submission package

Per the handbook, the submission is the repository plus its evidence:
source code, Docker stack, CI configuration, API documentation
(OpenAPI + Postman), test results with captured runs, deployment/incident/
security documentation, and demo material. Evidence types expected across
assessments include screenshots/recording, the API collection, logs, and —
once hosting accounts exist — a live URL. Anything not yet executed or
hosted must be labelled as such; fabricated evidence is worse than a
labelled gap.

## Viva / live-review preparation (handbook §11)

Be ready to, live and without notes:

- **Explain the architecture** end to end: web (3100) → API (4100) →
  pricing (5401) / search (5402) → PostgreSQL (5433) + Redis (6380) +
  BullMQ worker, and why each boundary exists.
- **Trace one booking journey** from browser click to database rows:
  search → quote → hold (TTL, locking) → reservation → sandbox payment →
  confirmation → notifications/audit, naming the state transitions and the
  idempotency keys at each step.
- **Distinguish mocks from completed features** honestly: sandbox payments,
  mock inventory/maps/email integrations and synthetic seed data (12
  destinations, 40 properties, demo accounts) are deliberate stand-ins;
  say what a real provider integration would change.
- Answer "what breaks first / how do you know" for double-booking, stale
  inventory, payment mismatch, cancellation failure and provider outage
  (see `docs/INCIDENT_REPORTS.md` and `docs/VIVA_GUIDE.md`).
