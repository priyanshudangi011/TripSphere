import { expect, type Page } from '@playwright/test';
import path from 'node:path';

export const ACCOUNTS = {
  traveler: { email: 'traveler@tripsphere.demo', home: '/traveler' },
  manager: { email: 'manager@tripsphere.demo', home: '/manager' },
  support: { email: 'support@tripsphere.demo', home: '/support' },
  admin: { email: 'admin@tripsphere.demo', home: '/admin' },
} as const;

export async function login(page: Page, account: { email: string; home: string }) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(process.env.EVALUATOR_PASSWORD ?? 'Demo@1234');
  const response = page.waitForResponse((r) => r.url().endsWith('/api/v1/auth/login') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  expect((await response).ok()).toBe(true);
  await expect(page).toHaveURL(new RegExp(account.home + '$'));
}

export async function capture(page: Page, name: string) {
  if (!process.env.TRIPSPHERE_SCREENSHOTS) return;
  await page.evaluate(async () => {
    await document.fonts.ready;
    const images = Array.from(document.images).filter((image) => {
      const rect = image.getBoundingClientRect();
      return rect.top < window.innerHeight && rect.bottom > 0;
    });
    await Promise.race([
      Promise.allSettled(images.map((image) => image.decode())),
      new Promise((resolve) => setTimeout(resolve, 2200)),
    ]);
  });
  await page.screenshot({ path: path.join(process.env.TRIPSPHERE_SCREENSHOTS, name + '.png'), animations: 'disabled' });
}
