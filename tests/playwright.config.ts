import { defineConfig, devices } from '@playwright/test';

// TripSphere E2E — AUTHORED, NOT EXECUTED.
// No browsers were downloaded in the authoring VM. First run:
//   docker compose up --build   (repo root; web on http://localhost:3100)
//   cd tests && npm install && npx playwright install chromium
//   npm run test:e2e
// Selectors use roles/labels/text where possible; expect to adjust a few
// against the web builder's final markup on the first real run.
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false, // journeys share seeded inventory; keep serial
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:3100',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
