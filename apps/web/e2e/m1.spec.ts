import { expect, test } from '@playwright/test';

test('M1: Owner signup, recovery codes, onboarding, logout, and login failure/success', async ({
  page,
}) => {
  await page.goto('/signup');
  await expect(page.getByRole('heading', { name: 'Create your shop account' })).toBeVisible();

  await page.getByLabel('Shop name').fill('Bazaar Shoes');
  await page.getByLabel('Your name').fill('Ramesh');
  await page.getByLabel('Username').fill('ramesh1');
  await page.getByLabel('Password (min 8 characters)').fill('secret1234');
  await page.getByRole('button', { name: 'Create new shop' }).click();

  // Recovery codes screen
  await expect(page.getByRole('heading', { name: 'Save your 10 recovery codes' })).toBeVisible();
  const continueBtn = page.getByRole('button', { name: 'Continue' });
  await expect(continueBtn).toBeDisabled();
  await page.getByLabel('I have saved these recovery codes safely').check();
  await expect(continueBtn).toBeEnabled();
  await continueBtn.click();

  // Onboarding wizard (4 steps)
  await expect(page.getByText('Step 1 of 4')).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Step 2 of 4')).toBeVisible();
  await page.getByRole('button', { name: 'Shoe store' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Step 3 of 4')).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Step 4 of 4')).toBeVisible();
  await page.getByRole('button', { name: 'Start billing' }).click();

  // Lands on Bill screen with bottom nav
  await expect(page.getByRole('button', { name: 'Scan barcode' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();

  // Logout
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to ShopSathi' })).toBeVisible();

  // Failure path: wrong password
  await page.getByLabel('Username').fill('ramesh1');
  await page.getByLabel('Password (min 8 characters)').fill('wrongpass99');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('Wrong username or password');

  // Happy path: correct password
  await page.getByLabel('Password (min 8 characters)').fill('secret1234');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Scan barcode' })).toBeVisible();
});
