# TripSphere — Test Results (actual runs only)

Environment: Linux VM, Node v24.22.1, npm 10.9.4, Python 3.12.3, no Docker/PostgreSQL/Redis.
Date: 2026-12-20 (IST). Ports: web 3100, api 4100, pricing 5401, search 5402.

| Suite | Command | Result |
|---|---|---|
| API (Vitest+Supertest) | `cd apps/api && npm test` | **17 passed, 0 failed** (1 file, 7.36s) — re-run by coordinator |
| Pricing (pytest) | `cd services/pricing && .venv/bin/python -m pytest -q` | **49 passed**, 1 warning, 0.75s — re-run by coordinator |
| Search (pytest) | `cd services/search && .venv/bin/python -m pytest -q` | **15 passed**, 1 warning, 0.62s — re-run by coordinator |
| Web build | `cd apps/web && npm run build` | Passed (Next.js 15.5, type-check incl., 9 routes, First Load 136–253 kB) |
| API/shared typecheck+build | `npm run typecheck && npm run build` (both packages) | Passed |
| End-to-end API flow | login→search→property→quote→hold→reservation→sandbox payment→mine→cancel + 4 role logins, live servers | All 200/201; see `docs/evidence/integration-run.txt` |
| Web smoke | `curl localhost:3100/` and `/login` (prod server, API also running) | 200 / 200 (builder B verified all 9 routes 200) |
| Pricing/search health | `curl localhost:5401/health`, `:5402/health` | 200 both |
| Pricing benchmark | `services/pricing/bench.py` (5×20,000 4-night quotes) | median **26,452 quotes/sec**, best 26,704.5 (`bench_results.json`) |
| OpenAPI/Postman/compose/CI YAML+JSON | Python `yaml.safe_load` / `json.load` | Parse OK (43 paths/46 ops; 50 Postman requests) |

## Capstone invariants (API test suite, demo-data mode)
- 10 concurrent holds for last room → exactly 1 succeeds, 9×409. ✅
- Overlapping stays rejected; adjacent (checkout=next checkin) stays allowed; checkout night free. ✅
- Expired hold releases inventory (lazy expiry, no worker needed); expired-hold confirmation rejected. ✅
- Payment failure → reservation not confirmed, retry succeeds. ✅
- Duplicate payment + duplicate webhook (eventId) + bad HMAC signature (401) handled. ✅
- Payment after hold expiry → compensation refund, reservation EXPIRED, inventory restored. ✅
- Cancellation restores inventory; refund replay idempotent; invalid state transitions 409. ✅
- RBAC, property-level authorization, booking ownership, support PII masking. ✅
- Paise-exact quote asserted (₹22,744.80). ✅

## Not executed (honest)
- Playwright E2E (`tests/e2e/` authored, browsers not downloaded/run).
- Docker Compose up / image builds (no Docker in VM).
- GitHub Actions hosted CI (no GitHub auth/push yet).
- Prisma migrate/seed against live PostgreSQL (no Postgres in VM; `prisma validate` engine download failed with network reset during build).
- Screenshots/visual QA in Chromium (no browser in this environment).
