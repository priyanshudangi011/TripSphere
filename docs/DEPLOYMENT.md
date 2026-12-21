# Deployment

## Verified temporary evaluator deployment

- [TripSphere public homepage](https://seasons-containing-conservation-katie.trycloudflare.com/)
- [Public API health](https://seasons-containing-conservation-katie.trycloudflare.com/api/v1/health)
- [Source repository](https://github.com/priyanshudangi011/TripSphere)

Verified on 2026-12-21. The origin runs in Docker Compose as `tripsphere-public`, with separate volumes, subnets, ports, database and secrets from the local evaluator stack. Cloudflare Quick Tunnel terminates HTTPS and forwards only the loopback Next.js origin. PostgreSQL and Redis stay on the internal data network. Next.js proxies API calls over the Compose edge network. The public URL opens the homepage. Login uses an individually selected role and a private evaluator password. The local default password was rejected on the public API.

The temporary address changes when the tunnel is recreated and stops serving when Docker Desktop, the host or the tunnel stops. Use the private handoff file under `artifacts/private` for the evaluator credentials. That directory and `.env.demo` are ignored by Git.

## Permanent capacity

Render offers free web and data services with idle, lifetime, and service-type restrictions. A continuously available standalone worker is outside the free service types. The Neon organization has a free plan and unused PostgreSQL capacity. Permanent zero-cost capacity for the complete worker, services, database access, and monitoring was not verified. No paid services were activated.

- [Render free service terms](https://render.com/docs/free)
- [Neon plan limits](https://neon.com/docs/introduction/plans)
- [Cloudflare Quick Tunnel behavior](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)

## Backup and incident checks

`scripts/verify-backup.mjs` takes a PostgreSQL custom dump, encrypts it with AES-256-GCM, validates it before restore, restores to a caller-supplied fresh database, and compares normalized record checksums. Supply a generated 32-byte backup key via `TRIPSPHERE_BACKUP_KEY` and keep the encrypted archive and key in private storage. The isolated capstone database restored successfully with matching data.

Compose provides health checks and rotated container logs. The GitHub `staging` environment is configured against the temporary evaluator endpoint. The [hosted staging workflow](https://github.com/priyanshudangi011/TripSphere/actions/runs/50771984257) verified the HTTPS homepage and PostgreSQL API. Cloud monitoring and a permanent production environment remain open.
