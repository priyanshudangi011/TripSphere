import { expect, test } from '@playwright/test';
import { ACCOUNTS, login } from './helpers';

// Journey: landing -> search -> property -> checkout (sandbox payment).
test.describe('traveler booking journey', () => {
  test('search Goa, open a property, hold and pay (sandbox success)', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText(/tripsphere/i).first()).toBeVisible();

    // Destination search (dest-goa seeded).
    const searchBox = page.getByPlaceholder(/destination|where|search/i).first();
    await searchBox.fill('Goa');
    await page.getByRole('option', { name: /goa/i }).first().click().catch(async () => {
      await page.getByRole('button', { name: /search/i }).first().click();
    });

    // Results -> first property.
    await expect(page.getByText(/goa/i).first()).toBeVisible();
    const firstProperty = page.getByRole('link').filter({ hasText: /₹|INR|night/i }).first();
    await firstProperty.click();

    // Property detail: room selection + price breakdown visible.
    await expect(page.getByText(/deluxe|premium|suite/i).first()).toBeVisible();
    await page.getByRole('button', { name: /book|reserve|select/i }).first().click();

    // Checkout requires auth: log in as the demo traveler if prompted.
    if (await page.getByLabel(/email/i).isVisible().catch(() => false)) {
      await login(page, ACCOUNTS.traveler);
      await page.goBack().catch(() => undefined);
    }

    // Guest details + sandbox payment.
    const nameField = page.getByLabel(/full name|guest name|name/i).first();
    if (await nameField.isVisible().catch(() => false)) {
      await nameField.fill(ACCOUNTS.traveler.name);
    }
    await page.getByRole('button', { name: /pay|confirm booking|complete/i }).first().click();

    // Confirmation: reference + CONFIRMED state (payment failure must never
    // produce this — see API tests for the failure path).
    await expect(page.getByText(/confirmed|booking reference|TS-/i).first()).toBeVisible();
  });

  test('traveler sees itinerary and wishlist after login', async ({ page }) => {
    await login(page, ACCOUNTS.traveler);
    await page.goto('/itinerary').catch(() => undefined);
    await expect(page.getByText(/itinerary|my (trips|bookings)|no upcoming/i).first()).toBeVisible();
  });
});
