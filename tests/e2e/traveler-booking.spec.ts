import { expect, test } from '@playwright/test';
import { ACCOUNTS, capture, login } from './helpers';

test('search, price, hold, payment retry, itinerary and cancellation use the live API', async ({ page }) => {
  await login(page, ACCOUNTS.traveler);
  await page.goto('/');
  await expect(page.getByRole('combobox', { name: 'Destination' })).toBeVisible();
  await capture(page, '01-home');
  await page.getByRole('combobox', { name: 'Destination' }).fill('Goa');
  await page.getByRole('option', { name: /Goa/ }).first().click();
  await page.getByRole('form', { name: 'Search stays' }).getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Stays in Goa' })).toBeVisible();
  await capture(page, '02-search');
  await page.getByRole('link', { name: 'View stay', exact: true }).first().click();
  const reserve = page.getByRole('link', { name: 'Reserve Deluxe Room' });
  await expect(reserve).toBeVisible();
  await capture(page, '03-property');
  await reserve.click();
  await page.getByLabel('Full name', { exact: true }).fill('Evaluator Guest');
  await page.getByLabel('Email', { exact: true }).fill(ACCOUNTS.traveler.email);
  await page.getByLabel('Phone', { exact: true }).fill('+91 98765 43210');
  await page.getByPlaceholder('TRIP10').fill('TRIP10');
  const held = page.waitForResponse((r) => r.url().endsWith('/api/v1/holds') && r.request().method() === 'POST');
  await page.getByRole('button', { name: /Continue.*hold my room/ }).click();
  const hold = await held;
  expect(hold.status()).toBe(201);
  expect((await hold.json()).data.quote.rulesVersion).toBe('v1');
  await expect(page.getByText(/room held by the server/i)).toBeVisible();
  await capture(page, '04-hold');
  await page.getByRole('radio', { name: /simulate failure/i }).check();
  await page.getByRole('button', { name: /^Pay .*sandbox/ }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Sandbox payment declined' })).toBeVisible();
  await page.getByRole('radio', { name: /simulate success/i }).check();
  await page.getByRole('button', { name: /^Pay .*sandbox/ }).click();
  await expect(page.getByRole('heading', { name: 'Booking confirmed!' })).toBeVisible();
  await capture(page, '05-confirmation');
  const reference = await page.getByText(/^TS[0-9]{6}$/).innerText();
  await page.getByRole('link', { name: 'View my trips' }).click();
  const trip = page.locator('section').filter({ has: page.getByText(reference, { exact: true }) })
    .filter({ has: page.getByRole('button', { name: 'Cancel booking', exact: true }) }).last();
  await expect(trip).toBeVisible();
  await capture(page, '06-traveler');
  await trip.getByRole('button', { name: 'Cancel booking', exact: true }).click();
  const cancellation = page.waitForResponse((r) => /\/reservations\/[^/]+\/cancel$/.test(r.url()) && r.request().method() === 'POST');
  await page.getByRole('dialog').getByRole('button', { name: 'Yes, cancel & refund' }).click();
  expect((await cancellation).ok()).toBe(true);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('mobile homepage maintains a usable viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('combobox', { name: 'Destination' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await capture(page, '07-mobile-home');
});
