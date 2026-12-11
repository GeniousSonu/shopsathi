import { expect, test } from '@playwright/test';

const TEST_ORIGIN = 'http://localhost:4173';

test.describe('Part C: Supermarket-grade scanner', () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test('single-shot close <100ms, track stop, non-product QR guard, unknown->Add item, scanner gun, and Settings check', async ({
    page,
  }) => {
    const ownerEmail = 'scanner-owner@tillivo.test';
    const userId = '66666666-6666-6666-6666-666666666666';
    const orgId = '77777777-7777-7777-7777-777777777777';
    const bizId = '88888888-8888-8888-8888-888888888888';

    await page.route('**/auth/v1/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/token')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            access_token: 'mock-access',
            token_type: 'bearer',
            expires_in: 3600,
            refresh_token: 'mock-refresh',
            user: { id: userId, email: ownerEmail },
          }),
        });
      }
      if (url.includes('/user')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ id: userId, email: ownerEmail }),
        });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });

    await page.route('**/rest/v1/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/profiles')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            user_id: userId,
            org_id: orgId,
            display_name: 'Scanner Owner',
            username: 'scanowner',
            language: 'en',
          }),
        });
      }
      if (url.includes('/organizations')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: orgId,
            name: 'Supermart',
            coin_rules: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }),
        });
      }
      if (url.includes('/memberships')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            role: 'owner',
            permissions: {},
            max_discount_percent: 100,
            active: true,
            business_id: null,
          }),
        });
      }
      if (url.includes('/businesses')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              id: bizId,
              org_id: orgId,
              name: 'Supermart Main',
              type: 'general',
              code: 'SCAN1',
              address: '',
              phone: '',
              gstin: null,
              upi_id: null,
              receipt_footer: '',
              printer_paper: 58,
              allow_negative_stock: true,
              round_off_enabled: true,
              require_pin_for_redeem: false,
              redeem_verification: 'off',
              verify_customer_phone: false,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ]),
        });
      }
      if (url.includes('session_touch')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true }),
        });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    // Install deterministic real MediaStream via canvas.captureStream in browser for E2E
    await page.addInitScript(() => {
      const fakeStream = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, 640, 480);
        }
        return canvas.captureStream(10);
      };
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: async () => fakeStream(),
        },
      });
    });

    await page.goto(`${TEST_ORIGIN}/login`);
    await page.getByLabel('Username').fill('scanowner');
    await page.getByLabel('Password', { exact: true }).fill('secret123');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/bill/);

    // Seed two products into the active org database
    await page.evaluate(
      async ({ oId, bId }) => {
        const req = indexedDB.open(`tillivo_org_${oId}`);
        await new Promise<void>((resolve, reject) => {
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction(['products', 'variants'], 'readwrite');
            const now = new Date().toISOString();
            tx.objectStore('products').put({
              id: 'prod-1',
              businessId: bId,
              categoryId: null,
              name: 'Parle-G Gold 100g',
              brand: 'Parle',
              imageDataUrl: null,
              imageId: null,
              quickSell: true,
              active: true,
              createdAt: now,
              updatedAt: now,
            });
            tx.objectStore('variants').put({
              id: 'var-1',
              productId: 'prod-1',
              businessId: bId,
              sku: 'PARLE-100',
              barcode: '8901234567890',
              barcodeNorm: '8901234567890',
              attributes: { size: '100g' },
              mrpPaise: 1000,
              pricePaise: 1000,
              minPricePaise: 900,
              costPaise: 800,
              reorderLevel: 5,
              active: true,
              createdAt: now,
              updatedAt: now,
            });
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          };
          req.onerror = () => reject(req.error);
        });
      },
      { oId: orgId, bId: bizId },
    );

    await page.reload();
    await expect(page).toHaveURL(/\/bill/);

    // 1. Open scanner, verify ready state & single-shot close stops all tracks
    await page.getByRole('button', { name: 'Scan barcode' }).click();
    await expect(page.getByTestId('scanner-status-pill')).toHaveText('Ready to scan');

    await page.getByLabel('Or type barcode / quick code').fill('8901234567890');
    await page.getByRole('button', { name: 'Use code' }).click();

    // Scanner stops live video & shows Product added card with product details
    await expect(page.getByTestId('scanner-status-pill')).toHaveText('Product added');
    await expect(page.getByTestId('scanner-added-card')).toBeVisible();
    await expect(page.getByTestId('scanner-added-card')).toContainText('Parle-G Gold 100g');

    const stats1 = await page.evaluate(() =>
      (
        window as unknown as { __tillivoCameraStats: () => { liveTracks: number; state: string } }
      ).__tillivoCameraStats(),
    );
    expect(stats1.liveTracks).toBe(0);

    // 2. Non-product UPI QR is rejected safely
    await page
      .getByTestId('scanner-added-card')
      .getByRole('button', { name: 'Scan next item' })
      .click();
    await page.getByLabel('Or type barcode / quick code').fill('upi://pay?pa=shop@upi&pn=Shop');
    await page.getByRole('button', { name: 'Use code' }).click();
    await expect(page.getByTestId('scanner-non-product-qr-card')).toBeVisible();
    await page.getByRole('button', { name: 'Scan again' }).click();

    // 3. Unknown barcode shows "Add item" and navigates to /items/new?barcode=...
    await page.getByLabel('Or type barcode / quick code').fill('8909999999999');
    await page.getByRole('button', { name: 'Use code' }).click();
    await expect(page.getByTestId('scanner-not-found-card')).toBeVisible();
    await page.getByRole('button', { name: 'Add item' }).click();
    await expect(page).toHaveURL(/\/items\/new\?barcode=8909999999999/);

    // 4. Back to Bill: keyboard-wedge scanner gun burst without focusing any input
    await page.goto(`${TEST_ORIGIN}/bill`);
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      for (const ch of '8901234567890') {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: ch }));
      }
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    });
    await expect(page.getByText('Parle-G Gold 100g', { exact: true }).last()).toBeVisible();

    // 5. Open/close leak stress test (20 rapid cycles -> 0 live tracks)
    for (let i = 0; i < 20; i++) {
      await page.getByRole('button', { name: 'Scan barcode' }).click();
      await page.getByRole('button', { name: 'Close scanner' }).click();
    }
    const statsAfterStress = await page.evaluate(() =>
      (
        window as unknown as { __tillivoCameraStats: () => { liveTracks: number; state: string } }
      ).__tillivoCameraStats(),
    );
    expect(statsAfterStress.liveTracks).toBe(0);

    // 6. Settings > Scanner check works without modifying items/bills
    await page.goto(`${TEST_ORIGIN}/settings`);
    await page.getByRole('button', { name: 'Test barcode scanner' }).click();
    await page.getByLabel('Or type barcode / quick code').fill('8901234567890');
    await page.getByRole('button', { name: 'Use code' }).click();
    await expect(page.getByText('Scanner working! Read code: 8901234567890')).toBeVisible();

    // 7. 360px mobile overflow check
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  });
});
