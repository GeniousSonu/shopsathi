import { expect, test } from '@playwright/test';

test('M9: Owner creates cashier, cashier restricted from More/Staff/Cost, and 5-PIN lockout works', async ({
  page,
}) => {
  await page.goto('/signup');
  await page.getByLabel('Shop name').fill('M9 Shoes');
  await page.getByLabel('Your name').fill('Uncle');
  await page.getByLabel('Username').fill('unclem9');
  await page.getByLabel('Password (min 8 characters)').fill('secret1234');
  await page.getByRole('button', { name: 'Create new shop' }).click();
  await page.getByLabel('I have saved these recovery codes safely').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start billing' }).click();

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
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByRole('tab', { name: 'Staff PIN' }).click();
  await page.getByLabel('Shop code').fill(shopCode);
  await page.getByLabel('Username').fill('raju');
  await page.getByLabel('6-digit PIN').fill('654321');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Scan barcode' })).toBeVisible();

  // Cashier restrictions: no More tab, /staff redirects to /bill
  await expect(page.getByRole('link', { name: 'More' })).toHaveCount(0);
  await page.goto('/staff');
  await expect(page).toHaveURL(/\/bill/);

  // Logout & verify 5 wrong PIN attempts lock account
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByRole('tab', { name: 'Staff PIN' }).click();
  await page.getByLabel('Shop code').fill(shopCode);
  await page.getByLabel('Username').fill('raju');
  await page.getByLabel('6-digit PIN').fill('000000');
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: 'Sign in' }).click();
  }
  await expect(page.getByRole('alert')).toContainText('10 minutes');
});

