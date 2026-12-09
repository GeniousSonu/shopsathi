import { expect, test } from '@playwright/test';
import { signupOwner } from './supabaseMock';

test.describe('QA Full Coverage: Security, XSS, Boundaries, Entitlements, PWA', () => {
  test('XSS payloads render inert, Indic/emoji names work, and deep links while logged out redirect', async ({
    page,
    context,
  }) => {
    let dialogFired = false;
    page.on('dialog', async (d) => {
      dialogFired = true;
      await d.dismiss();
    });

    // Deep link while logged out redirects to /login
    await page.goto('/items/new');
    await expect(page).toHaveURL(/\/login/);
    await page.goto('/platform');
    await expect(page.getByText('Page not found.')).toBeVisible();

    await signupOwner(page, context, { shopName: 'QA Security Shop', username: 'qasec' });

    // Non-admin cannot access /platform
    await page.goto('/platform');
    await expect(page.getByText(/Platform admin/i)).toHaveCount(0);
    await page.goto('/bill');

    // XSS payload in product name + brand + emoji + Hindi
    const xssPayload = '<img src=x onerror=alert(1)> Bata 👟 जूता';
    await page.getByRole('link', { name: 'Items', exact: true }).click();
    await page.getByRole('link', { name: 'Add item', exact: true }).click();
    await page.getByLabel('Product name').fill(xssPayload);
    await page.getByLabel('Brand').fill('<script>alert("xss")</script>');
    await page.getByLabel('Selling price (₹)').fill('499');
    await page.getByLabel('Barcode').fill('8901234000999');
    await page.getByRole('button', { name: 'Save item' }).click();
    await page.getByRole('button', { name: 'Skip' }).click();

    await expect(page.getByText(xssPayload)).toBeVisible();
    expect(dialogFired).toBe(false);

    // Zero sync jargon on main screens (/bill, /items, /customers, /more)
    for (const route of ['/bill', '/items', '/customers', '/more']) {
      await page.goto(route);
      const bodyText = await page.locator('main').innerText();
      expect(bodyText.toLowerCase()).not.toContain('demo mode');
      expect(bodyText.toLowerCase()).not.toContain('manual sync');
    }

    // Landscape 640x360 overflow check
    await page.setViewportSize({ width: 640, height: 360 });
    await page.goto('/bill');
    const landscapeOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(landscapeOverflow).toBe(false);
  });

  test('PWA manifest, offline fallback route, and Data status page', async ({ page, context }) => {
    await signupOwner(page, context, { shopName: 'QA PWA Shop', username: 'qapwa' });

    const manifestRes = await page.request.get('/manifest.webmanifest');
    expect(manifestRes.ok()).toBe(true);
    const manifest = (await manifestRes.json()) as { name?: string; short_name?: string };
    expect(manifest.name).toBe('Tillivo');
    expect(manifest.short_name).toBe('Tillivo');

    await page.goto('/sync');
    await expect(page.getByRole('heading', { name: 'Data status' })).toBeVisible();

    await page.goto('/offline');
    await expect(page.locator('body')).toContainText(/Tillivo|offline/i);
  });
});
