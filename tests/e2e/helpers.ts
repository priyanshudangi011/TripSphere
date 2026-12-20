import { expect, type Page } from '@playwright/test';

// Demo accounts per CONTRACT.md (synthetic, password Demo@1234 for all).
export const ACCOUNTS = {
  traveler: { email: 'traveler@tripsphere.demo', password: 'Demo@1234', name: 'Aarav Mehta' },
  manager: { email: 'manager@tripsphere.demo', password: 'Demo@1234', name: 'Meera Kapoor' },
  support: { email: 'support@tripsphere.demo', password: 'Demo@1234', name: 'Rohan Shah' },
  admin: { email: 'admin@tripsphere.demo', password: 'Demo@1234', name: 'Priya Nair' },
} as const;

export async function login(page: Page, account: { email: string; password: string }) {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(account.email);
  await page.getByLabel(/password/i).fill(account.password);
  await page.getByRole('button', { name: /log ?in|sign ?in/i }).click();
  // Landing anywhere authenticated: dashboard/account/itinerary/home with logout.
  await expect(
    page.getByRole('button', { name: /log ?out|sign ?out/i }).or(page.getByText(/dashboard|itinerary|my (trips|bookings)/i).first()),
  ).toBeVisible();
}
