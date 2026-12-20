# TripSphere — Viva Guide (handbook §11 live-review prep)

Answer in your own words; every answer below is a prompt, not a script to
memorise. If you don't know, say so and reason from the design — examiners
reward that over bluffing, especially on mocks vs completed features.

## Architecture

**Q: Walk me through the system in one minute.**
Web (Next.js, 3100) → booking API (Express, 4100, `/api/v1`) → pricing
(Python, 5401) and search (FastAPI, 5402) → PostgreSQL (5433) + Redis
(6380) + BullMQ worker. Contract-first: `CONTRACT.md` fixed ports,
endpoints, envelope, demo accounts before builders split the work.

**Q: Why separate pricing and search services?**
Pricing is a pure, configurable calculator (seasonal/weekend/occupancy
rules, promo, GST, fees) — independently testable and benchmarkable, no DB
access. Search aggregates availability and ranks properties; its ranking
assumptions are documented separately. Both are handbook assessments
(05/06) in their own right.

**Q: Trace a booking from browser to database.**
Search `GET /properties` → property + availability → `POST /quotes`
(priced, nothing held) → `POST /holds` (Idempotency-Key, TTL 600s,
transaction + exclusion constraint) → `POST /reservations`
(`PENDING_PAYMENT`) → `POST /payments` sandbox → verified success →
`CONFIRMED` → notifications + audit rows. Cancellation reverses it with
fee tiers and an idempotent refund.

## Consistency (the capstone)

**Q: Two users click "book" on the last room simultaneously. What happens?**
Both request holds; the DB exclusion constraint
(`room_type_id WITH =`, `daterange(check_in, check_out, '[)') WITH &&`,
via `btree_gist`) lets exactly one transaction commit. The other gets
`409 SOLD_OUT`. Half-open ranges mean checkout day never conflicts with
the next check-in.

**Q: Why not just check availability in application code?**
Check-then-insert races. The check is fine for UX; the guarantee must live
in the database, the only place all writers serialise.

**Q: What if a user abandons checkout?**
Hold expires after `HOLD_TTL_SECONDS` (600); worker releases inventory,
and expiry is also checked lazily on read so a dead worker/Redis flush
cannot resurrect it.

**Q: Payment fails or the webhook arrives twice?**
Failure leaves `PENDING_PAYMENT`, never `CONFIRMED`. Webhooks are
HMAC-signed, deduplicated by `eventId`, and amount-checked
(`422 AMOUNT_MISMATCH`); replays are no-ops. Idempotency-Key on
holds/reservations/payments/cancel/refunds makes client retries safe.

## Pricing & search

**Q: Explain a quote.** Base nightly → weekend +15% → seasonal (Dec/Jan
+25%, Apr–Jun +10%) → occupancy >70% +12% → extra guest >2 ₹800/night →
promo `TRIP10` 10% capped ₹3000 → GST 12% → service fee 5%. Money is
INR, 2dp, paise-safe; nightly breakdown is returned, not just a total.

**Q: Cancellation fees?** >7 days free, 3–7d 25%, 1–3d 50%, <1d 100% of
room total; taxes refunded proportionally.

**Q: How does search rank?** State the documented assumptions from the
search service (price/rating/relevance sorts per contract) and admit
where ranking is heuristic rather than learned.

## Security

**Q: Who can see a booking?** Owner, assigned-property manager, support
(masked email/phone), admin. A booking reference alone grants nothing.
Managers are scoped to assigned properties (demo: prop-01..prop-08).
Refresh tokens rotate with reuse detection; role changes and refunds are
audit-logged. Details: `docs/SECURITY.md`.

## Infra, CI/CD, deployment — answer honestly

**Q: Is it deployed?** Not yet. ₹0 plan is written (`docs/DEPLOYMENT.md`:
consolidated container or Vercel + Render/Railway/Fly/Koyeb + Neon/
Supabase + Upstash, quotas to verify at signup), but **deployment is
incomplete until GitHub/hosting accounts are provided**. Same for CI:
`.github/workflows/ci.yml` is authored (lint/typecheck, web, API with
Postgres+Redis services, Python matrix, Docker builds, migration check,
security scan, manual Playwright, approval-gated staging) but has no
hosted run yet. Docker Compose is authored with healthchecks, isolated
networks and named volumes; first execution is on the laptop/CI.

**Q: What is mocked?** Sandbox card payments (no real money), mock
maps/geocoding/email/hotel-inventory providers, synthetic seed data
(12 destinations, 40 properties, 4 demo accounts). Completed: search,
pricing rules, holds/concurrency, reservation state machine, RBAC,
signed-webhook handling, four role portals, Docker/CI definitions,
OpenAPI + Postman contracts.

## Incidents

Be able to narrate each of the five (`docs/INCIDENT_REPORTS.md`): double
booking, stale inventory, payment mismatch, cancellation failure,
provider outage — detection, containment, recovery, root cause, impact,
regression test — and which are covered by local tests vs pending a live
exercise (provider outage is the honest weak spot).

## Likely curveballs

- **Timezone boundaries:** dates are property-local `YYYY-MM-DD`, nights
  half-open, timestamps UTC ISO — say why mixing them causes off-by-one
  inventory bugs.
- **What breaks first at scale?** Search aggregation and hold contention
  on popular properties; then Redis queue throughput. Name the metric
  you'd watch (`/admin/metrics`, `/admin/jobs`).
- **What would you do with a real budget?** Managed Postgres with PITR,
  real payment provider, separate worker scaling, blocking security
  scans, executed E2E in CI on every PR.
