import { expect, test } from '@playwright/test';
import { ACCOUNTS, capture, login } from './helpers';

test('manager views charts and persists an inventory rate through the calendar', async ({ page }) => {
  await login(page, ACCOUNTS.manager);
  await expect(page.getByRole('heading', { name: 'Property manager' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Inventory calendar' })).toBeVisible();
  await capture(page, '08-manager');
  await page.getByRole('tab', { name: 'Inventory calendar' }).click();
  const cell = page.getByRole('button', { name: /^Edit .*rooms at/ }).first();
  await expect(cell).toBeVisible();
  await capture(page, '09-inventory');
  await cell.click();
  const rate = page.getByLabel('Nightly rate', { exact: true });
  const initialRate = await rate.inputValue();
  await rate.fill(String(Number(initialRate) + 50));
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/v1/manager/inventory') && r.request().method() === 'PATCH');
  await page.getByRole('button', { name: 'Save inventory' }).click();
  expect((await saved).ok()).toBe(true);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await cell.click();
  await expect(rate).toHaveValue(String(Number(initialRate) + 50));
});
