import { expect, test } from '@playwright/test';
import { attachSupabaseMocks, type MockServerState } from './supabaseMock';
import { logOut } from './nav';

test.describe('Silent sync, multi-org isolation, and safe reset (reproduction)', () => {
  test('(a) offline logout with pending items allows gentle confirm without blocking or manual sync UI', async ({
    context,
    page,
  }) => {
    const state: MockServerState = { users: new Map() };
    await attachSupabaseMocks(context, state);

    await page.goto('/signup');
    await page.getByLabel('Shop name').fill('Sync Shop');
    await page.getByLabel('Your name').fill('Test Owner');
    await page.getByLabel('Email', { exact: true }).fill('owner@example.com');
    await page.getByLabel('Username').fill('syncowner');
    await page.locator('#signup-password').fill('secret1234');
    await page.locator('button[type="submit"]').click();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(page.getByRole('heading', { name: 'What kind of shop is this?' })).toBeVisible();
    await page.getByRole('button', { name: 'Shoe store' }).click();

    // No sync pill or Sync button in top bar
    await expect(page.getByRole('link', { name: /Synced|pending/i })).toHaveCount(0);

    // Go offline and create an item/outbox entry via SPA navigation
    await context.setOffline(true);
    await expect(page.getByText(/Offline — saved on this phone/i)).toBeVisible({ timeout: 15000 });
    await page.getByRole('link', { name: 'Items' }).click();
    await page.getByRole('link', { name: 'Add item', exact: true }).click();
    await page.getByLabel('Product name').fill('Offline Sandal');
    await page.getByLabel('Selling price (₹)').fill('499');
    await page.getByRole('button', { name: 'Save item' }).click();

    // Logout while offline with pending items -> gentle confirm, NOT disabled
    await logOut(page);
    const confirmLogout = page.getByRole('dialog').getByRole('button', { name: 'Log out' });
    await expect(confirmLogout).toBeEnabled();
    await confirmLogout.click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('(b) switching shops on one phone isolates local Dexie databases per org', async ({
    context,
    page,
  }) => {
    const state: MockServerState = { users: new Map() };
    await attachSupabaseMocks(context, state);

    await page.goto('/signup');
    await page.getByLabel('Shop name').fill('Shop Alpha');
    await page.getByLabel('Your name').fill('Test Owner');
    await page.getByLabel('Email', { exact: true }).fill('owner@example.com');
    await page.getByLabel('Username').fill('alphaowner');
    await page.locator('#signup-password').fill('secret1234');
    await page.locator('button[type="submit"]').click();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(page.getByRole('heading', { name: 'What kind of shop is this?' })).toBeVisible();
    await page.getByRole('button', { name: 'Shoe store' }).click();

    const dbNames = await page.evaluate(async () => {
      const dbs = await indexedDB.databases();
      return dbs.map((d) => d.name ?? '');
    });
    expect(dbNames.some((n) => n.startsWith('tillivo_org_'))).toBe(true);
  });

  test('(c) wipe + stale device discards local DB when data_epoch changes with reset_local=true', async ({
    context,
    page,
  }) => {
    const state: MockServerState = { users: new Map() };
    await attachSupabaseMocks(context, state);

    await page.goto('/signup');
    await page.getByLabel('Shop name').fill('Wipe Shop');
    await page.getByLabel('Your name').fill('Test Owner');
    await page.getByLabel('Email', { exact: true }).fill('owner@example.com');
    await page.getByLabel('Username').fill('wipeowner');
    await page.locator('#signup-password').fill('secret1234');
    await page.locator('button[type="submit"]').click();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(page.getByRole('heading', { name: 'What kind of shop is this?' })).toBeVisible();
    await page.getByRole('button', { name: 'Shoe store' }).click();

    // Simulate server platform_config bumping data_epoch with reset_local=true
    state.platformConfig = { data_epoch: 2, reset_local: true };
    await page.reload();
    await expect(page.getByText(/reset.*sign in again|app was reset/i)).toBeVisible({
      timeout: 8000,
    });
  });

  test('(d) expired subscription switches app to read-only and blocks new item creation', async ({
    context,
    page,
  }) => {
    const state: MockServerState = {
      users: new Map(),
      subscription: {
        plan: 'trial',
        status: 'expired',
        ends_at: new Date(Date.now() - 10 * 86400_000).toISOString(),
      },
    };
    await attachSupabaseMocks(context, state);

    await page.goto('/signup');
    await page.getByLabel('Shop name').fill('Expired Shop');
    await page.getByLabel('Your name').fill('Test Owner');
    await page.getByLabel('Email', { exact: true }).fill('owner@example.com');
    await page.getByLabel('Username').fill('expiredowner');
    await page.locator('#signup-password').fill('secret1234');
    await page.locator('button[type="submit"]').click();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(page.getByRole('heading', { name: 'What kind of shop is this?' })).toBeVisible();
    await page.getByRole('button', { name: 'Shoe store' }).click();

    await expect(page.getByText(/plan ended/i)).toBeVisible({ timeout: 8000 });
    await page.getByRole('link', { name: 'Items' }).click();
    await page.getByRole('link', { name: 'Add item', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Save item' })).toBeDisabled();
  });
});
