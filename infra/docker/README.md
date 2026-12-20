# infra/docker — notes

Authored files only: **Docker was not available in the authoring VM, so nothing
here has been built or run yet.** First real run happens on the user's Windows
laptop (Docker Desktop) or in CI once the repo is pushed.

## Layout

| Path | Owner | Purpose |
|---|---|---|
| `docker-compose.yml` (repo root) | Builder D (infra) | Whole local stack |
| `infra/docker/postgres/init/01-extensions.sql` | Builder D | `btree_gist`, `pgcrypto`, `pg_trgm` on first DB boot |
| `apps/web/Dockerfile` | Web builder | Next.js image, listens on 3100 |
| `apps/api/Dockerfile` | API builder | Express API on 4100 **and** BullMQ worker (`npm run worker`) |
| `services/pricing/Dockerfile` | Python builder | Pricing service on 5401, `GET /health` |
| `services/search/Dockerfile` | Python builder | Search service on 5402, `GET /health` |

At authoring check time (2026-12-20) none of the four Dockerfiles existed yet —
other builders were working in parallel. `docker compose build` will fail
until they land; that is expected, not a compose defect.

## Expectations placed on the Dockerfiles

- Web image must accept build arg `NEXT_PUBLIC_API_URL` and listen on 3100.
- API image must include `wget` (or compose healthcheck must be changed to a
  node one-liner) and expose an npm `worker` script for the worker service.
- Python images must answer `GET /health` with 200 and include `python`
  (used by the healthcheck); no `curl`/`wget` assumption is made for them.
- Images should run as a non-root user and not bake secrets.

## Networks

- `edge` — web + api only (browser-facing).
- `app` — api, worker, pricing, search (service-to-service).
- `data` — `internal: true`; postgres + redis have no outbound route, and
  pricing cannot reach the database at all (it is a pure calculator).

Host ports still publish postgres (5433) and redis (6380) for local tooling
(Prisma Studio, psql, redis-cli). Remove those mappings outside local dev.

## First run (on a machine with Docker)

```bash
cp .env.example .env          # then change every secret
docker compose up --build     # postgres/redis/pricing/search gate api+web
docker compose ps             # all services should report (healthy)
curl http://localhost:4100/api/v1/health
curl http://localhost:4100/api/v1/ready
```

Migrations + seed are **not** run automatically by compose (deliberate: schema
changes should be an explicit step). Run them once the API is up, e.g.
`docker compose exec api npx prisma migrate deploy` and the seed command the
API builder documents, then re-check `/ready`.

## Resetting local data

`docker compose down -v` deletes the `tripsphere_pgdata` / `tripsphere_redisdata`
named volumes. That is also the only way the init SQL re-runs automatically.
