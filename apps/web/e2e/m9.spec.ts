import { expect, test } from '@playwright/test';
import { signupOwner } from './supabaseMock';

test('M9: Owner creates cashier, cashier restricted from More/Staff/Cost, and 5-PIN lockout works', async ({
  page,
  context,
}) => {
  await signupOwner(page, context, { shopName: 'M9 Shoes', username: 'unclem9' });

  // Create cashier
  await page.getByRole('link', { name: 'More' }).click();
  await page.getByRole('link', { name: 'Staff & Permissions' }).click();
  const shopCode = (await page.locator('p.text-heading').first().textContent())?.trim() ?? '';
  await page.getByRole('button', { name: 'Add staff' }).click();
  await page.getByLabel('Staff name').fill('Raju Boy');
  await page.getByLabel('Username').fill('raju');
  await page.getByLabel('6-digit PIN').fill('654321');
  await page.getByRole('button', { name: 'Save staff' }).click();
  await expect(page.getByText('Raju Boy')).toBeVisible();

  // Logout & login as cashier
  await page.getByRole('link', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByRole('tab', { name: 'Staff PIN' }).click();
  await page.getByLabel('Shop code').fill(shopCode);
  await page.getByLabel('Username').fill('raju');
  await page.getByLabel('6-digit PIN').fill('654321');
  await page.locator('button[type="submit"]').click();
  await expect(page.getByRole('button', { name: 'Scan barcode' })).toBeVisible();

  // Cashier restrictions: no Staff/Settings in More, /staff redirects to /bill
  await page.getByRole('link', { name: 'More' }).click();
  await expect(page.getByRole('link', { name: 'Staff & Permissions' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Settings' })).toHaveCount(0);
  await page.goto('/staff');
  await expect(page).toHaveURL(/\/bill/);

  // Logout via More & verify 5 wrong PIN attempts lock account
  await page.getByRole('link', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByRole('tab', { name: 'Staff PIN' }).click();
  await page.getByLabel('Shop code').fill(shopCode);
  await page.getByLabel('Username').fill('raju');
  await page.getByLabel('6-digit PIN').fill('000000');
  for (let i = 0; i < 5; i++) {
    await page.locator('button[type="submit"]').click();
  }
  await expect(page.getByRole('alert')).toContainText('10 minutes');
});
