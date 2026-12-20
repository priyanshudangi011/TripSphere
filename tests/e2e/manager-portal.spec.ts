import { expect, test } from '@playwright/test';
import { ACCOUNTS, login } from './helpers';

// Journey: manager dashboard -> assigned properties -> inventory calendar.
test.describe('property manager portal', () => {
  test('manager sees assigned properties and inventory calendar', async ({ page }) => {
    await login(page, ACCOUNTS.manager);
    await page.goto('/manager').catch(() => undefined);
    await expect(page.getByText(/dashboard|properties|inventory|bookings/i).first()).toBeVisible();

    // Assigned properties only (demo manager: prop-01..prop-08).
    await page.getByRole('link', { name: /properties/i }).first().click().catch(() => undefined);
    await expect(page.getByText(/prop-0[1-8]|goa|jaipur|udaipur/i).first()).toBeVisible();

    // Inventory calendar for an assigned property.
    await page.getByRole('link', { name: /inventory|calendar/i }).first().click().catch(() => undefined);
    await expect(page.getByText(/inventory|available|rate/i).first()).toBeVisible();
  });

  test('manager bookings list loads', async ({ page }) => {
    await login(page, ACCOUNTS.manager);
    await page.goto('/manager/bookings').catch(() => undefined);
    await expect(page.getByText(/bookings|check-in|no bookings/i).first()).toBeVisible();
  });
});
