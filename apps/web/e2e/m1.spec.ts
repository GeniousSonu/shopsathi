import { expect, test } from '@playwright/test';
import { attachSupabaseMocks, type MockServerState } from './supabaseMock';
import { appNav, logOut } from './nav';

test('M1: Simplified owner signup, 1-tap onboarding, logout, and login failure/success', async ({
  context,
  page,
}) => {
  const state: MockServerState = { users: new Map() };
  await attachSupabaseMocks(context, state);

  await page.goto('/signup');
  await expect(page.getByRole('heading', { name: 'Create my shop' })).toBeVisible();

  await page.getByLabel('Shop name').fill('Bazaar Shoes');
  await page.getByLabel('Your name').fill('Test Owner');
  await page.getByLabel('Email', { exact: true }).fill('owner@example.com');
  await page.getByLabel('Username').fill('ramesh1');
  await page.locator('#signup-password').fill('secret1234');
  await page.getByRole('button', { name: 'Create my shop' }).click();
  await page.getByRole('button', { name: 'Skip for now' }).click();

  // Straight into 1-screen onboarding (no blocking recovery step)
  await expect(page.getByRole('heading', { name: 'What kind of shop is this?' })).toBeVisible();
  await page.getByRole('button', { name: 'Shoe store' }).click();

  // Lands on Bill screen with dismissible recovery banner & bottom nav
  await expect(page.getByRole('button', { name: 'Scan barcode' })).toBeVisible();
  await expect(page.getByText('Save your recovery code')).toBeVisible();
  await expect(appNav(page)).toBeVisible();

  // Logout via More -> Log out (online auto-flushes and signs out directly)
  await logOut(page);
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();

  // Failure path: wrong password
  await page.getByLabel('Username').fill('ramesh1');
  await page.locator('#owner-password').fill('wrongpass99');
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole('alert')).toContainText('Username or password is wrong');

  // Happy path: correct password (with capitals & trailing space)
  await page.getByLabel('Username').fill('  Ramesh1  ');
  await page.locator('#owner-password').fill('secret1234');
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole('button', { name: 'Scan barcode' })).toBeVisible();
});
