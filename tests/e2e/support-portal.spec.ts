import { expect, test } from '@playwright/test';
import { ACCOUNTS, capture, login } from './helpers';

test('support can inspect reservations and create a persisted case', async ({ page }) => {
  await login(page, ACCOUNTS.support);
  await expect(page.getByRole('heading', { name: 'Support console' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Search reservations' }).fill('TS100000');
  await expect(page.getByRole('button', { name: /TS100000/ })).toBeVisible();
  await capture(page, '10-support');
  await page.getByRole('tab', { name: /Support cases/ }).click();
  const subject = 'Evaluator follow-up ' + Date.now();
  await page.getByLabel('Case subject').fill(subject);
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/v1/support/cases') && r.request().method() === 'POST');
  await page.getByRole('button', { name: /create case/i }).click();
  expect((await saved).status()).toBe(201);
  await expect(page.getByText(subject, { exact: true })).toBeVisible();
});
