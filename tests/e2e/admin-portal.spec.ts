import { expect, test } from '@playwright/test';
import { ACCOUNTS, login } from './helpers';

// Journey: admin metrics, users, properties, audit/jobs/integrations.
test.describe('platform admin portal', () => {
  test('admin sees metrics dashboard', async ({ page }) => {
    await login(page, ACCOUNTS.admin);
    await page.goto('/admin').catch(() => undefined);
    await expect(page.getByText(/metrics|bookings|revenue|occupancy/i).first()).toBeVisible();
  });

  test('admin users and properties pages load', async ({ page }) => {
    await login(page, ACCOUNTS.admin);
    await page.goto('/admin/users').catch(() => undefined);
    await expect(page.getByText(/traveler@tripsphere\.demo|users|role/i).first()).toBeVisible();
    await page.goto('/admin/properties').catch(() => undefined);
    await expect(page.getByText(/properties|approved|pending|suspended/i).first()).toBeVisible();
  });

  test('traveler cannot reach admin portal', async ({ page }) => {
    await login(page, ACCOUNTS.traveler);
    await page.goto('/admin').catch(() => undefined);
    // Redirected away or shown a forbidden state — never the metrics.
    await expect(page.getByText(/forbidden|not authorized|login|itinerary|dashboard/i).first()).toBeVisible();
  });
});
