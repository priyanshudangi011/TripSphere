# TripSphere E2E tests (Playwright)

**Authored, not executed.** Browsers were not downloaded in the authoring
VM, and the web app was being built in parallel — expect selector tweaks
on the first real run. Do not report these as passing until they have run.

Journeys (`e2e/`, against `http://localhost:3100` by default):

- `traveler-booking.spec.ts` — landing → search Goa → property → checkout
  (sandbox success) + itinerary.
- `manager-portal.spec.ts` — dashboard, assigned properties, inventory
  calendar, bookings.
- `support-portal.spec.ts` — reservation lookup with masked PII, cases.
- `admin-portal.spec.ts` — metrics, users, properties, and a traveler
  being kept out of `/admin`.

Run (once the stack is up):

```bash
docker compose up --build        # repo root
cd tests
npm install
npx playwright install chromium  # first time only
npm run test:e2e                 # BASE_URL env overrides localhost:3100
```

CI: the `e2e-playwright` job in `.github/workflows/ci.yml` is manual-only
(`workflow_dispatch` with `run_e2e`) and `continue-on-error` until a first
green run; then promote it to pull requests.
