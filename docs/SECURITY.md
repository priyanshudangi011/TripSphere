# TripSphere — Security Notes (Assessment 04: Booking Security)

Scope honesty: this is a student platform with synthetic data and sandbox
payments. The controls below are the design implemented in `apps/api`
(API builder) and reflected in `docs/openapi.yaml`; builder D authored the
infra/docs side and did not independently penetration-test anything.

## Authentication & sessions

- Email/password login, passwords hashed (bcrypt/argon2 — API builder's
  choice, never stored or logged in plain text).
- Short-lived JWT access token (default 900s) + rotating refresh token
  (default 7d). **Reuse detection:** presenting an already-rotated refresh
  token revokes the entire token family (`401 TOKEN_REUSE_DETECTED`).
- Logout revokes the refresh token; logout is idempotent.
- Demo accounts (`traveler@tripsphere.demo`, `manager@tripsphere.demo`,
  `support@tripsphere.demo`, `admin@tripsphere.demo`, password `Demo@1234`)
  are synthetic and must never exist in a deployment holding real data.

## Authorisation (RBAC + ownership)

Roles: `TRAVELER`, `PROPERTY_MANAGER`, `SUPPORT_AGENT`, `PLATFORM_ADMIN`.
Role alone is never sufficient — every object access also checks ownership:

- Traveler: only own reservations/wishlist/itinerary/notifications.
- Manager: only assigned properties (demo manager: prop-01..prop-08);
  inventory/rate-plan/booking actions outside that set return 403/404.
- Support: reservation search with **masked guest email/phone**; refunds
  and cases allowed, role changes not.
- Admin: metrics, users/roles, property approval, audit, jobs,
  integrations. Admins cannot demote themselves.
- Booking references are unguessable and never sufficient on their own:
  `GET /reservations/:id` still requires an authorised identity, so a
  leaked reference does not leak the booking.

## Payment status verification

- No real money: `sandbox_card` only. A reservation becomes `CONFIRMED`
  only on verified success — never on client assertion.
- Webhook `POST /payments/webhook` requires header `x-sandbox-signature`
  = HMAC-SHA256 of the raw body with `SANDBOX_WEBHOOK_SECRET`;
  bad signature → `401 INVALID_SIGNATURE`.
- Callbacks deduplicated by `eventId`; amount/currency mismatch →
  `422 AMOUNT_MISMATCH`, payment flagged for support, booking **not**
  confirmed.
- `Idempotency-Key` required on holds, reservations, payments, cancel and
  refunds: retries cannot double-book, double-charge or double-refund.

## Data protection & platform

- Secrets only via environment (`.env` gitignored, `.env.example` holds
  dev-only placeholders); distinct secrets per environment.
- Compose network isolation: `data` network is `internal: true` (Postgres/
  Redis unreachable from outside), pricing service has no DB access at all.
  Host-published DB/Redis ports are a local-dev convenience — remove them
  in any hosted deployment; DB access there is private/SSL only.
- Input validation on every endpoint (dates `YYYY-MM-DD`, half-open night
  ranges, guest/room bounds); parameterised queries via Prisma (no string
  SQL from user input); CORS locked to the web origin.
- Rate limiting on auth and booking endpoints (`429 RATE_LIMITED`).
- Audit log for manager inventory changes, role changes, property
  approval, refunds and support actions, correlated by `x-request-id`.
- Dependency scanning in CI (`npm audit`, `pip-audit`) — currently
  non-blocking/reporting; make high/critical blocking before any real
  deployment.
- HTTPS is provided by the hosting platform in the deployment plan
  (`docs/DEPLOYMENT.md`); locally everything is plain HTTP on localhost,
  which must be stated plainly in the viva.

## Known limitations

- No MFA, no email verification, no real payment provider (PCI scope is
  therefore zero — and so is any claim of production payment readiness).
- Free-tier hosting (₹0 plan) limits WAF/backup/monitoring options.
- Security tests are functional (auth/RBAC/webhook cases in the API suite);
  no third-party audit or pen-test has been performed.
