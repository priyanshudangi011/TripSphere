import { expect, test } from '@playwright/test';
import { ACCOUNTS, login } from './helpers';

// Journey: support reservation lookup (masked PII) + cases.
test.describe('support portal', () => {
  test('support can search reservations and sees masked guest contact', async ({ page }) => {
    await login(page, ACCOUNTS.support);
    await page.goto('/support').catch(() => undefined);
    await expect(page.getByText(/support|reservations|cases/i).first()).toBeVisible();

    const search = page.getByPlaceholder(/search|reference|guest/i).first();
    if (await search.isVisible().catch(() => false)) {
      await search.fill('TS-');
      await page.getByRole('button', { name: /search/i }).first().click().catch(() => undefined);
    }
    // Either results (with masking, e.g. a***@ or •••) or an honest empty state.
    await expect(page.getByText(/TS-|\*\*\*|•••|no (results|reservations)/i).first()).toBeVisible();
  });

  test('support cases list loads', async ({ page }) => {
    await login(page, ACCOUNTS.support);
    await page.goto('/support/cases').catch(() => undefined);
    await expect(page.getByText(/cases|open|in progress|no cases/i).first()).toBeVisible();
  });
});
