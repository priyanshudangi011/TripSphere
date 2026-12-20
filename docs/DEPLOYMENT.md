# TripSphere — Deployment Plan (₹0 budget)

> **Permanent deployment is incomplete until the user provides GitHub and
> hosting accounts.** No accounts have been created, nothing is hosted, and
> no live URL exists yet. This document is the concrete plan to execute the
> moment those accounts exist. Free-tier quotas change frequently — every
> limit below must be re-verified at signup time; do not quote them in the
> viva as facts.

## Shape of the problem

Seven processes (web, api, worker, pricing, search, postgres, redis) do not
fit most free tiers as seven separate services. Two realistic ₹0 shapes:

### Option A — consolidated single container (recommended for the demo)

One free web-service container running a process supervisor (or a small
entrypoint script) that starts api + pricing + search + worker, with the
Next.js web app either in the same container or on a static/SSR free tier.
Postgres and Redis move to managed free tiers (below). Trade-offs: no
independent scaling, cold starts, one crash can take everything down —
acceptable for an evaluator demo, and it keeps every CONTRACT.md port
working internally.

### Option B — split across free tiers

- **Web:** Vercel free tier (Next.js native) — set `NEXT_PUBLIC_API_URL` to
  the public API URL.
- **API + worker:** Render / Railway / Fly.io / Koyeb free or trial tier
  (verify current offer; several have removed always-free web services or
  require a card). Worker may need to run inside the API process
  (BullMQ worker in-process flag) if only one service is free.
- **Pricing + search:** same host as additional small services if quota
  allows, else fold into the consolidated container (Option A) or run as
  in-process fallbacks behind the same HTTP contract.
- **PostgreSQL:** Neon or Supabase free tier (verify storage/branch limits
  and whether `btree_gist` can be enabled — it is a trusted extension on
  both, but confirm at signup).
- **Redis:** Upstash free tier (verify command/day caps; BullMQ polling can
  burn quota — tune stalled-check intervals).

Whichever option: the database must **not** be publicly reachable with the
dev password; use the provider's private/SSL connection string, and never
publish postgres/redis ports the way local compose does for tooling.

## Environment separation

| Env | Where | Data | Secrets |
|---|---|---|---|
| local | Docker Compose on the user's laptop | Seed (12 destinations, 40 properties, demo accounts) | `.env` from `.env.example`, dev-only values |
| staging | Free host, GitHub Environment `staging` with required reviewers | Seed, resettable | Host secret store; distinct JWT/webhook secrets |
| production/demo | Same host shape, separate service/DB | Seed only — **no real guest/payment data, ever, on free tiers** | Host secret store; rotated from staging |

Rules: no secret in git (`.env` is gitignored), demo password `Demo@1234`
only ever guards synthetic accounts, `NEXT_PUBLIC_API_URL` is public by
design and must point at the deployed API, CORS origin locked to the web
origin.

## Release procedure (once accounts exist)

1. Push to `github.com/priyanshudangi011/tripsphere`; enable branch
   protection on `main` (required PR review + CI green) — Assessment 10/11
   evidence starts here.
2. Create GitHub Environment `staging` with required reviewers; the CI
   `staging` job then genuinely gates on approval.
3. Provision Postgres (enable `btree_gist`, `pgcrypto`, `pg_trgm`) and
   Redis; store `DATABASE_URL`/`REDIS_URL` as host secrets.
4. Deploy images/services; run migrations explicitly
   (`prisma migrate deploy`) — never auto-migrate on boot in production.
5. Seed demo data (idempotent seed script from the database builder).
6. Smoke-check: `GET /api/v1/health`, `GET /api/v1/ready`, login as each
   demo role, one full hold → reservation → sandbox payment → cancel flow.
7. Tag the release (`v1.0.0` semantic tag) and record the live URL +
   screenshots in the traceability report.

## Health, monitoring, backups

- `/health` = liveness (process up), `/ready` = dependencies answer.
  Point the host's health check at `/ready` for the API.
- Logs: host log stream, structured with `x-request-id`; admin
  `/admin/jobs` + `/admin/integrations` for queue/provider state.
- Backups: rely on the managed Postgres free-tier backup if offered
  (verify), plus a manual pre-demo dump:
  `pg_dump "$DATABASE_URL" > tripsphere-$(date +%F).sql`.
  Restore drill: `psql "$DATABASE_URL" < dump.sql` into a scratch DB,
  run migrations status + seed check + smoke flow. A backup that has
  never been restored is a hope, not a backup — do the drill once and
  record the date here: _not yet performed (no hosting account)._
- Redis is cache/queue only: losing it loses pending jobs, not bookings;
  hold expiry must also be enforced lazily on read so a Redis flush can
  never resurrect an expired hold.

## Evaluator demo fallback

If hosting is unavailable on demo day, in order of preference:

1. Local Docker Compose on the user's Windows laptop
   (`docker compose up --build`, web on http://localhost:3100).
2. Local non-Docker run (each app/service started directly; ports per
   CONTRACT.md).
3. Recorded walkthrough (`docs/DEMO_SCRIPT.md`) + Postman collection
   against a local API + captured test results — labelled as recording,
   never passed off as live.
