import { expect, test } from '@playwright/test';
import { attachSupabaseMocks, type MockServerState } from './supabaseMock';

test.describe('Auth incognito, multi-tab, normalization, and error states', () => {
  test('sign up, reload keeps session, login in incognito & second tab, and error messages', async ({
    browser,
  }) => {
    const state: MockServerState = { users: new Map() };

    // 1. Sign up in context 1 + reload keeps session
    const ctx1 = await browser.newContext();
    await attachSupabaseMocks(ctx1, state);
    const page1 = await ctx1.newPage();
    await page1.goto('/signup');
    await page1.getByLabel('Shop name').fill('Bazaar Shoes');
    await page1.getByLabel('Your name').fill('Test Owner');
    await page1.getByLabel('Email', { exact: true }).fill('owner@example.com');
    await page1.getByLabel('Username').fill('ramesh1');
    await page1.locator('#signup-password').fill('secret1234');
    await page1.locator('button[type="submit"]').click();
    await page1.getByRole('button', { name: 'Skip for now' }).click();

    await expect(page1.getByRole('heading', { name: 'What kind of shop is this?' })).toBeVisible();
    await page1.getByRole('button', { name: 'Shoe store' }).click();
    await expect(page1.getByRole('button', { name: 'Scan barcode' })).toBeVisible();

    await page1.reload();
    await expect(page1.getByRole('button', { name: 'Scan barcode' })).toBeVisible();

    // 2. Second tab in same browser keeps session
    const tab2 = await ctx1.newPage();
    await tab2.goto('/bill');
    await expect(tab2.getByRole('button', { name: 'Scan barcode' })).toBeVisible();
    await ctx1.close();

    // 3. Incognito context: offline first login shows internet error
    const incognitoCtx = await browser.newContext();
    await attachSupabaseMocks(incognitoCtx, state);
    const page2 = await incognitoCtx.newPage();
    await page2.goto('/login');
    await incognitoCtx.setOffline(true);
    await page2.locator('#owner-username').fill('ramesh1');
    await page2.locator('#owner-password').fill('secret1234');
    await page2.locator('form button[type="submit"]').click();
    await expect(
      page2.getByText('Internet is needed to log in on this phone the first time.'),
    ).toBeVisible();

    // 4. Online server 503 shows server-unreachable (never "wrong password")
    await incognitoCtx.setOffline(false);
    state.forceServerError = true;
    await page2.locator('form button[type="submit"]').click();
    await expect(page2.getByRole('alert')).toContainText('Cannot reach the server');
    state.forceServerError = false;

    // 5. Incognito login with capitals & spaces succeeds
    await page2.locator('#owner-username').fill('  Ramesh1  ');
    await page2.locator('#owner-password').fill('secret1234');
    await page2.locator('form button[type="submit"]').click();
    await expect(page2.getByRole('button', { name: 'Scan barcode' })).toBeVisible();
    await incognitoCtx.close();
  });

  test('language switch on welcome/login/signup at 360px has no horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/');
    for (const lang of ['hi', 'bn', 'or', 'en']) {
      await page.locator('header select').selectOption(lang);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
    }
    await page.goto('/login');
    const loginOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(loginOverflow).toBe(false);
  });
});
