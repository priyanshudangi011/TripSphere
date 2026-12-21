# TripSphere

TripSphere is a synthetic travel search, hotel inventory, and reservation platform for Orion LMS Project 11. Travelers can search stays, reserve dates, pay with a sandbox card, cancel, and see their itineraries. Property managers edit date-specific availability and rates. Support and platform administrators have separate API-authorized workspaces.

[Open the temporary HTTPS evaluator demo](https://seasons-containing-conservation-katie.trycloudflare.com/).

## Run the evaluator stack

Install Docker Desktop with Compose v2. From the repository root, run:

```sh
docker compose up --build -d --wait
docker compose ps -a
docker compose logs migrate
```

Open http://localhost:3100. The same-origin API proxy is http://localhost:3100/api/v1. Compose applies the versioned Prisma migrations and runs the idempotent runtime seed before starting the API and worker. Ports bind to loopback. The data network is internal.

| Account | Role |
| --- | --- |
| `traveler@tripsphere.demo` | Traveler |
| `manager@tripsphere.demo` | Property manager |
| `support@tripsphere.demo` | Support agent |
| `admin@tripsphere.demo` | Platform administrator |

The local development password is `Demo@1234`. For an isolated evaluator deployment, set a private `EVALUATOR_PASSWORD` before the first seed and build with `NEXT_PUBLIC_PRIVATE_EVALUATOR=true`. Use independent database, JWT, webhook, and service credentials through an ignored environment file. Production API startup requires PostgreSQL and explicit signing secrets.

## Test

- [Test results](docs/TEST_RESULTS.md) includes commands and captured results.
- [OpenAPI](docs/openapi.yaml) and the [Postman collection](docs/TripSphere.postman_collection.json) describe the API. The collection can be run with Newman against the synthetic local stack.
- [Architecture](ARCHITECTURE.md) explains service ownership, the database model, and the booking transaction.
- [Handbook assessment traceability](docs/ASSESSMENT_TRACEABILITY_REPORT.md) records evidence and known gaps.
- [Deployment](docs/DEPLOYMENT.md) describes the local and temporary HTTPS environments.
- [Incident reports](docs/INCIDENT_REPORTS.md) contain the drills and recovery evidence.
- [GitHub repository](https://github.com/priyanshudangi011/TripSphere) and [Actions](https://github.com/priyanshudangi011/TripSphere/actions).

Use synthetic guest data and sandbox payments. The property photos are illustrative.
