# Chromium evaluator tests

Start the complete Compose stack from the repository root. Then install the test dependencies and a Playwright Chromium browser:

```sh
npm ci --prefix tests
cd tests
npx playwright install chromium
npm run test:e2e
```

The tests use the running API and PostgreSQL, including sandbox payment failure and retry, traveler cancellation, manager inventory edits, support-case creation and admin access controls. Use `BASE_URL` to override the default http://localhost:3100. The default password is for the isolated development stack. Set `EVALUATOR_PASSWORD` for a private evaluator environment. Set `TRIPSPHERE_SCREENSHOTS` to a directory to capture successful journey screenshots.

GitHub Actions runs the Chromium suite on push and PR. Build logs, traces and reports are uploaded from the browser job.
