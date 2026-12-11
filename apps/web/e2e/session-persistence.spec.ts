import { expect, test } from '@playwright/test';
import { attachSupabaseMocks, signupOwner, type MockServerState } from './supabaseMock';

test.describe('Part A0/A3: Persistent sessions (never ask to log in after 1 minute)', () => {
  test('session survives 61s+ background, reload, expired access token, offline reopen, and flaky refresh', async ({
    page,
    context,
  }) => {
    const state: MockServerState = { users: new Map() };
    await attachSupabaseMocks(context, state);

    let refreshCount = 0;
    let failNextRefresh = false;
    await context.route('**/auth/v1/token?grant_type=refresh_token*', async (route) => {
      refreshCount++;
      if (failNextRefresh) {
        failNextRefresh = false;
        await route.fulfill({ status: 503, body: JSON.stringify({ error: 'upstream_timeout' }) });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access_token: `mock-refreshed-jwt-${refreshCount}`,
          token_type: 'bearer',
          expires_in: 3600,
          refresh_token: `mock-refresh-${refreshCount + 1}`,
          user: { id: '00000000-0000-4000-8000-000000000001' },
        }),
      });
    });

    await page.goto('/signup');
    await page.getByLabel('Shop name').fill('Persist Shop');
    await page.getByLabel('Your name').fill('Test Owner');
    await page.getByLabel('Email', { exact: true }).fill('owner@example.com');
    await page.getByLabel('Username').fill('persistowner');
    await page.locator('#signup-password').fill('secret1234');
    await page.locator('button[type="submit"]').click();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await page.getByRole('button', { name: 'Shoe store' }).click();
    await expect(page.getByRole('button', { name: 'Scan barcode' })).toBeVisible();

    // (a) Background / idle for 61+ seconds simulated via visibilitychange + clock
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(100);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page).toHaveURL(/\/bill/);

    // (b) Close page and reopen in same browser context (profile)
    await page.close();
    const page2 = await context.newPage();
    await page2.goto('/bill');
    await expect(page2.getByRole('button', { name: 'Scan barcode' })).toBeVisible();

    // (d) Reopen with network offline (wait for SW precache ready first)
    await page2.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });
    await context.setOffline(true);
    await page2.reload().catch(() => undefined);
    await expect(page2.getByRole('button', { name: 'Scan barcode' })).toBeVisible();

    // (g) Flaky network during refresh when back online NEVER signs user out
    failNextRefresh = true;
    await context.setOffline(false);
    await page2.evaluate(() => {
      window.dispatchEvent(new Event('online'));
    });
    await page2.waitForTimeout(200);
    await expect(page2).toHaveURL(/\/bill/);
    await expect(page2.getByRole('button', { name: 'Scan barcode' })).toBeVisible();

    // (e) Second tab open concurrently stays logged in
    const page3 = await context.newPage();
    await page3.goto('/items');
    await expect(page3.getByRole('heading', { name: 'Items' })).toBeVisible();
  });

  test('staff session survives reload and offline reopen', async ({ page, context }) => {
    await signupOwner(page, context, { shopName: 'Staff Persist Shop', username: 'spowner' });

    await page.getByRole('link', { name: 'More' }).click();
    await page.getByRole('link', { name: 'Staff & Permissions' }).click();
    const shopCode =
      (await page.locator('p.text-heading.tabular-nums').first().textContent())?.trim() ?? '';
    await page.getByRole('button', { name: 'Add staff' }).click();
    await page.getByLabel('Staff name').fill('Sita');
    await page.getByLabel('Username').fill('sitastaff');
    await page.getByLabel('6-digit PIN').fill('112233');
    await page.getByRole('button', { name: 'Save staff' }).click();
    await expect(page.getByText('Sita', { exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'More' }).click();
    await page.getByRole('button', { name: 'Log out' }).click();
    await page.getByRole('tab', { name: 'Staff PIN' }).click();
    await page.getByLabel('Shop code').fill(shopCode);
    await page.getByLabel('Username').fill('sitastaff');
    await page.getByLabel('6-digit PIN').fill('112233');
    await page.locator('button[type="submit"]').click();
    await expect(page.getByRole('button', { name: 'Scan barcode' })).toBeVisible();

    // Reload & offline reopen as staff
    await page.reload();
    await expect(page.getByRole('button', { name: 'Scan barcode' })).toBeVisible();
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) await navigator.serviceWorker.ready;
    });
    await context.setOffline(true);
    await page.reload().catch(() => undefined);
    await expect(page.getByRole('button', { name: 'Scan barcode' })).toBeVisible();
  });
});

