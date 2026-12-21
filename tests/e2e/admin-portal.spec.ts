import { expect, test } from '@playwright/test';
import { ACCOUNTS, capture, login } from './helpers';

test('admin sees operations and live users and property approvals', async ({ page }) => {
  await login(page, ACCOUNTS.admin);
  await expect(page.getByRole('heading', { name: 'Platform admin' })).toBeVisible();
  await expect(page.getByText(/^[1-9]\d* reservations$/)).toBeVisible();
  await capture(page, '11-admin');
  await page.getByRole('tab', { name: 'Users', exact: true }).click();
  await expect(page.getByText(ACCOUNTS.traveler.email, { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Properties & partners' }).click();
  await expect(page.getByText(/prop-01/).first()).toBeVisible();
});

test('traveler is denied admin UI and API access', async ({ page, request }) => {
  await login(page, ACCOUNTS.traveler);
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem('ts_auth') ?? '{}').token);
  const denied = await request.get('/api/v1/admin/users', { headers: { Authorization: 'Bearer ' + token } });
  expect(denied.status()).toBe(403);
  await page.goto('/admin');
  await expect(page.getByText(/workspace needs the PLATFORM ADMIN/)).toBeVisible();
});
