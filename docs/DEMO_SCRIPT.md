# TripSphere — Live Demo Script (4 roles)

Pre-flight (say it out loud — honesty is part of the demo): stack running
locally via Docker Compose or direct processes, web at
http://localhost:3100, API at http://localhost:4100/api/v1. Data is
synthetic seed (12 destinations, 40 properties); payments are sandbox.
If hosting is live by demo day, swap in the public URL and say so.
Demo accounts, password `Demo@1234` for all:
`traveler@tripsphere.demo`, `manager@tripsphere.demo`,
`support@tripsphere.demo`, `admin@tripsphere.demo`.

Keep a second tab open with the Postman collection / `docs/openapi.yaml`
for "show me the API" moments, and `docs/TEST_RESULTS.md` for test
evidence. Total target: 12–15 minutes.

## 1. Traveler — Aarav Mehta (5 min) — the capstone journey

1. Landing → search **Goa** (`dest-goa`), pick dates, guests/rooms.
   Point out filters (price, type, amenities, stars, rating, cancellation)
   and sorts (price/rating/relevance).
2. Open a property → room types (deluxe/premium/suite), per-night
   availability, cancellation policy.
3. Quote with promo `TRIP10`: narrate the nightly breakdown — weekend/
   seasonal adjustments, GST 12%, service fee 5%, promo cap ₹3000.
   "A quote holds nothing."
4. Checkout → hold created (mention TTL countdown + Idempotency-Key) →
   guest details → reservation `PENDING_PAYMENT` with reference.
5. Pay with sandbox card, `simulate: success` → `CONFIRMED`. Show
   itinerary + notification.
6. Optional, if time: repeat with `simulate: failure` on a second booking
   and show it stays `PENDING_PAYMENT` — payment failure never confirms.
7. Cancel the first booking; show fee tier calculation and refund amount.

## 2. Property manager — Meera Kapoor (3 min)

1. Login → dashboard scoped to assigned properties prop-01..prop-08.
   "She cannot see or touch prop-09 onwards — try it."
2. Inventory calendar for prop-01: change one night's availability/rate;
   show the traveler search reflecting it (stale-inventory defence).
3. Rate plans list/create.
4. Bookings list → check-in a confirmed booking → check-out. Show an
   invalid transition being rejected (`409 INVALID_STATE`) if safe to do.

## 3. Support agent — Rohan Shah (2–3 min)

1. Search reservations by reference; point out masked guest email/phone.
2. Open a case on the cancelled booking; move it Open → In progress.
3. Issue/confirm the refund (idempotent — click twice, one refund).
4. Audit trail: every action above is recorded with actor + request id.

## 4. Platform admin — Priya Nair (2–3 min)

1. Metrics: bookings, revenue, occupancy, cancellation/refund rates —
   computed from the DB, not hard-coded.
2. Users: change a role (and show self-demotion is blocked).
3. Properties: suspend one property → it vanishes from traveler search;
   existing bookings untouched. Re-approve it.
4. Jobs + integrations health: hold-expiry/notification/refund queues,
   pricing/search/sandbox status. `/health` vs `/ready` if asked.

## Closing (1 min) — mocks vs completed, blockers

- Completed: search, pricing, holds/concurrency (exclusion constraint),
  reservation lifecycle, RBAC + masking, signed/deduplicated webhooks,
  four portals, Docker/CI definitions, OpenAPI + Postman.
- Mocked: sandbox payments, maps/email/inventory providers, seed data.
- Pending user accounts: GitHub push (branch protection, PR reviews,
  hosted CI evidence) and ₹0 hosting (live URL, HTTPS). Plan:
  `docs/DEPLOYMENT.md`. Nothing about this is hidden in the traceability
  report — invite the examiner to check it.

## Fallbacks

- Host down → local Compose; Compose down → direct processes on contract
  ports; everything down → recorded walkthrough + Postman against local
  API, labelled as a recording. See `docs/DEPLOYMENT.md`.
