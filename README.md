# TripSphere — Travel Search, Hotel Inventory & Reservation Platform

**Developer:** Priyanshu Dangi · **Project 11, Orion LMS** · 15 assessments · 1500 points
Target repo: `github.com/priyanshudangi011/tripsphere` (push pending GitHub auth — see [PROGRESS.md](PROGRESS.md))

> All properties, reviews, offers and payments are **synthetic demo data** — not real booking inventory. No real payments are processed.

## What it is
A complete travel booking product: premium Next.js frontend (landing, search with filters/sort/compare/wishlist/map, property details, multi-step checkout with hold countdown, traveler account), four role workspaces (Traveler, Property Manager with inventory calendar + rate plans, Booking Support Agent, Platform Administrator), an Express booking API with a database-safe reservation-consistency capstone, a Decimal-only Python pricing engine, a FastAPI explainable search/recommendation service, PostgreSQL/Prisma schema with a non-overlap exclusion constraint, Redis/BullMQ worker + transactional outbox, Docker Compose stack and GitHub Actions CI.

## Demo accounts (synthetic, password `Demo@1234`)
| Role | Email |
|---|---|
| Traveler | traveler@tripsphere.demo |
| Property Manager | manager@tripsphere.demo |
| Support Agent | support@tripsphere.demo |
| Platform Admin | admin@tripsphere.demo |

## Run locally (no Docker needed — demo-data mode)
```bash
# 1) API  → http://localhost:4100/api/v1/health
cd packages/shared && npm install && npm run build
cd ../../apps/api && npm install && npm run build && npm start
# 2) Web  → http://localhost:3100
cd apps/web && npm install && npm run build && npm start
# 3) Pricing → :5401   Search → :5402
cd services/pricing && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && .venv/bin/uvicorn pricing.app:app --port 5401
cd services/search  && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && .venv/bin/uvicorn search.app:app --port 5402
```
Without `DATABASE_URL` the API runs in a clearly-labeled **synthetic demo-data mode** (in-memory store, same capstone logic) and the web app falls back to embedded synthetic data if the API is unreachable. See [ARCHITECTURE.md](ARCHITECTURE.md) for the honest trade-off.

## Run the full stack (Docker, PostgreSQL authoritative)
```bash
cp .env.example .env   # set real secrets outside local dev
docker compose up --build
# web :3100  api :4100  pricing :5401  search :5402  postgres :5433  redis :6380  worker
cd packages/database && npx prisma migrate deploy && npm run seed
```
> Authored but not yet executed in the build VM (no Docker there) — verify on first run.

## Tests
```bash
cd apps/api && npm test                                  # 17 Vitest/Supertest (capstone concurrency etc.)
cd services/pricing && .venv/bin/python -m pytest -q     # 49 passed
cd services/search  && .venv/bin/python -m pytest -q     # 15 passed
```
Actual results: [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md) · evidence: `docs/evidence/integration-run.txt`

## Docs
[ARCHITECTURE](ARCHITECTURE.md) · [PROGRESS](PROGRESS.md) · [Assessment traceability](docs/ASSESSMENT_TRACEABILITY_REPORT.md) · [Handbook summary](docs/HANDBOOK_SUMMARY.md) · [OpenAPI](docs/openapi.yaml) · [Postman](docs/TripSphere.postman_collection.json) · [Deployment ₹0 plan](docs/DEPLOYMENT.md) · [Security](docs/SECURITY.md) · [Incidents](docs/INCIDENT_REPORTS.md) · [Viva guide](docs/VIVA_GUIDE.md) · [Demo script](docs/DEMO_SCRIPT.md)

## Known limitations (honest)
- Prisma/PostgreSQL runtime repository layer not yet wired — API demo store is the runtime fallback; schema, migration SQL (btree_gist exclusion constraint) and idempotent seed are complete but not yet executed against live Postgres.
- Docker/CI/Playwright authored, not yet executed (no Docker/GitHub auth/browser in build VM).
- Permanent ₹0 deployment pending user-provided GitHub/hosting accounts. Hosting cost so far: ₹0.
