# TripSphere — Incident Simulation Reports (Assessment 15)

Five exercises. **Honesty note:** these are simulation write-ups of the
designed defences. Where a local automated test covers the scenario, that
is stated; a live game-day exercise against a running stack is still
pending (no Docker/hosting in the authoring environment). No logs, metrics
or timestamps have been fabricated — fields that need real evidence say so.

Format per incident: detection → containment → recovery → root cause →
impact → regression test.

---

## 1. Double booking (two guests, same room, overlapping nights)

- **Detection:** concurrency test (parallel holds for the last room) and,
  in production, the DB exclusion-constraint violation surfacing as
  `409 SOLD_OUT`; admin metrics showing negative availability would be a
  severity-1 signal.
- **Containment:** the losing transaction is rejected atomically — there
  is never a moment where both holds exist. No manual containment needed
  if the constraint holds; if a double booking is ever observed, freeze
  sales for that room type (manager sets availability 0) before fixing.
- **Recovery:** contact the later guest, offer alternative room/dates or
  full refund via support refund flow; release the erroneous hold.
- **Root cause (simulated):** check-then-insert race without DB-level
  protection, or a missing `btree_gist` exclusion constraint after a
  migration. Defence: exclusion constraint on
  `(room_type_id, daterange(check_in, check_out, '[)'))` + transactional
  hold creation + idempotency keys.
- **Impact:** one guest displaced; refund + goodwill cost; trust damage.
- **Regression test:** API concurrency suite — N parallel `POST /holds`
  for the final room, exactly one succeeds, rest get `409 SOLD_OUT`;
  overlapping-but-not-identical date ranges and back-to-back stays
  (checkout day = next check-in) both covered. **Covered by local
  automated tests** (captured run: `docs/TEST_RESULTS.md`); live exercise
  pending.

## 2. Stale inventory (search shows rooms that are actually sold out)

- **Detection:** quote/hold returning `409 SOLD_OUT` for a property search
  just displayed; support cases; availability-vs-bookings reconciliation
  query.
- **Containment:** hold creation is the source of truth — search may be
  stale, inventory mutation never is. Shorten search cache TTL; force
  revalidation at quote time.
- **Recovery:** purge/refresh the search cache (Redis), re-aggregate
  availability, verify counts per night against holds+bookings.
- **Root cause (simulated):** cached availability not invalidated on
  hold/confirm/cancel, or worker lag on expiry. Defence: invalidate on
  every inventory mutation, lazy hold-expiry check on read, availability
  always recomputed from holds+bookings at hold time.
- **Impact:** guest disappointment at checkout; no financial loss if the
  hold correctly rejects.
- **Regression test:** book the last room, assert search/availability no
  longer offers it; expire a hold, assert the room returns. **Covered by
  local automated tests** for availability correctness; cache-staleness
  timing under load is **pending live exercise**.

## 3. Payment mismatch (webhook amount ≠ reservation total)

- **Detection:** webhook handler compares amount/currency before
  confirming; mismatch returns `422 AMOUNT_MISMATCH`, flags the payment,
  and creates a support-visible audit entry.
- **Containment:** reservation stays `PENDING_PAYMENT` — never confirmed
  on mismatched money. Duplicate callbacks are deduplicated by `eventId`
  so retries cannot flip the state.
- **Recovery:** support reconciles with the (sandbox) provider reference,
  then either accepts a corrected payment or refunds/cancels per policy;
  provider reconciliation report lists unmatched `providerRef`s.
- **Root cause (simulated):** promo/tax rounding drift between quote and
  charge, currency confusion, or a tampered callback (also caught by HMAC
  signature verification). Defence: paise-safe 2dp money, server-side
  total as the only truth, signed + deduplicated webhooks.
- **Impact:** booking unconfirmed until resolved; guest communication
  needed; no silent revenue leakage.
- **Regression test:** webhook with wrong amount, wrong currency, bad
  signature, and replayed `eventId` — none confirm the booking.
  **Covered by local automated tests**; live provider exercise pending
  (sandbox only by design).

## 4. Cancellation failure (cancel errors, inventory/refund not released)

- **Detection:** cancel endpoint error rate, reservations stuck in
  `CANCELLED`-pending states, refund queue failures in `/admin/jobs`,
  guest support cases.
- **Containment:** cancellation is idempotent (`Idempotency-Key` +
  already-cancelled returns the original result), so safe retries are the
  first response; inventory release and refund are separate steps so a
  refund failure never re-blocks the room.
- **Recovery:** worker retries failed refunds with backoff; support can
  re-issue via `POST /refunds` (idempotent — never a double payout);
  manually verify per-night availability after recovery.
- **Root cause (simulated):** provider timeout mid-refund, worker crash
  between state change and job enqueue. Defence: transactional outbox /
  enqueue-inside-transaction, idempotent refund records, fee tiers
  (>7d free, 3–7d 25%, 1–3d 50%, <1d 100%) computed server-side.
- **Impact:** guest money delayed; room unsellable until inventory
  release is confirmed.
- **Regression test:** cancel at each fee tier boundary, double-cancel,
  refund retry after simulated failure. **Covered by local automated
  tests** for tiers/idempotency; worker-crash recovery is **pending live
  exercise**.

## 5. Provider outage (pricing/search/payment sandbox unavailable)

- **Detection:** `/ready` failing dependency checks, `/admin/integrations`
  health, timeouts from API to pricing (5401) / search (5402).
- **Containment:** fail closed where money/inventory is concerned (no
  hold without a verified quote), degrade gracefully where safe (search
  falls back to DB-backed listing or a clear "try again" state; existing
  confirmed bookings are unaffected). Circuit-breaker/timeout budgets so
  a hung provider cannot exhaust API connections.
- **Recovery:** restart/redeploy the failed service (compose
  `restart: unless-stopped` locally), replay queued jobs, reconcile
  payments by `providerRef`, verify hold expiries processed during the
  outage.
- **Root cause (simulated):** crashed pricing container, Redis eviction,
  sandbox provider downtime. Defence: healthchecks + `depends_on:
  service_healthy`, stateless services, queue-backed retries.
- **Impact:** new bookings paused or degraded; in-flight holds expire
  safely; confirmed stays untouched.
- **Regression test:** kill pricing/search mid-flow in a local stack and
  assert clean errors + recovery. **Pending live exercise** — needs the
  running Docker stack; only unit-level timeout/error handling is covered
  locally today. This is the weakest-evidence incident and is labelled so.
