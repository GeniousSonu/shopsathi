import { expect, test } from '@playwright/test';

const TEST_ORIGIN = 'http://localhost:4173';

test.describe('Five Areas End-to-End', () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test('covers onboarding guard, dynamic categories, Unicode search, product detail/edit, and returns/voids', async ({
    page,
  }) => {
    const userId = '55555555-1111-1111-1111-111111111111';
    const orgId = '55555555-2222-2222-2222-222222222222';
    const bizId = '55555555-3333-3333-3333-333333333333';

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
            user: { id: userId, email: 'five@shop.local' },
          }),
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
            display_name: 'Five Owner',
            username: 'fiveowner',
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
            name: 'Five Shop',
            coin_rules: null,
            onboarding_state: 'completed',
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
              name: 'Five Shoe Store',
              type: 'shoe',
              code: 'FIV1',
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
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.goto(`${TEST_ORIGIN}/login`);
    await page.getByLabel('Username').fill('fiveowner');
    await page.getByLabel('Password', { exact: true }).fill('secret123');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/bill/);

    // Area 1: Completed user visiting /signup or /onboarding redirects to /bill
    await page.goto(`${TEST_ORIGIN}/signup`);
    await expect(page).toHaveURL(/\/bill/);
    await page.goto(`${TEST_ORIGIN}/onboarding`);
    await expect(page).toHaveURL(/\/bill/);

    // Area 2: Dynamic Categories CRUD
    await page.goto(`${TEST_ORIGIN}/categories`);
    await page.getByLabel('New category name (e.g. Formal)').fill('Formal');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('Formal', { exact: true })).toBeVisible();

    await page.getByLabel('New category name (e.g. Formal)').fill('Sports');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('Sports', { exact: true })).toBeVisible();

    // Seed product + variant + 2 bills (for search, product detail, and return/void tests)
    await page.evaluate(
      async ({ bId }) => {
        const dbs = await indexedDB.databases();
        const orgDbInfo = dbs.find((d) => d.name?.startsWith('tillivo_org_'));
        if (!orgDbInfo?.name) throw new Error('Org DB missing');
        const req = indexedDB.open(orgDbInfo.name);
        await new Promise<void>((resolve, reject) => {
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction(
              ['products', 'variants', 'stockMovements', 'bills', 'billItems', 'payments'],
              'readwrite',
            );
            const now = new Date().toISOString();
            tx.objectStore('products').put({
              id: 'p-bata',
              businessId: bId,
              categoryId: null,
              name: 'Bata Runner',
              brand: 'Bata',
              imageDataUrl: null,
              imageId: null,
              quickSell: true,
              active: true,
              createdAt: now,
              updatedAt: now,
            });
            tx.objectStore('variants').put({
              id: 'v-bata-8',
              productId: 'p-bata',
              businessId: bId,
              sku: 'BATA-8',
              barcode: '8901234567890',
              barcodeNorm: '8901234567890',
              attributes: { size: '8', color: 'Black' },
              mrpPaise: 149900,
              pricePaise: 129900,
              minPricePaise: 110000,
              costPaise: 90000,
              reorderLevel: 5,
              active: true,
              createdAt: now,
              updatedAt: now,
            });
            tx.objectStore('stockMovements').put({
              id: 'sm-open',
              businessId: bId,
              variantId: 'v-bata-8',
              qtyDelta: 10,
              reason: 'opening',
              refId: null,
              note: 'Opening',
              createdBy: 'owner',
              deviceId: null,
              createdAt: now,
              updatedAt: now,
            });
            tx.objectStore('bills').put({
              id: 'bill-ret-1',
              businessId: bId,
              billNo: 'FIV-0001',
              deviceId: null,
              customerId: null,
              subtotalPaise: 259800,
              itemDiscountPaise: 0,
              billDiscountPaise: 0,
              coinRedeemed: 0,
              coinDiscountPaise: 0,
              roundOffPaise: 0,
              totalPaise: 259800,
              status: 'completed',
              approvedBy: null,
              publicToken: 'tok-ret-1',
              createdBy: 'owner',
              createdAt: now,
              updatedAt: now,
            });
            tx.objectStore('billItems').put({
              id: 'bi-ret-1',
              billId: 'bill-ret-1',
              businessId: bId,
              variantId: 'v-bata-8',
              nameSnapshot: 'Bata Runner',
              barcodeSnapshot: '8901234567890',
              attributesSnapshot: { size: '8', color: 'Black' },
              qty: 2,
              mrpPaise: 149900,
              unitPricePaise: 129900,
              discountPaise: 0,
              lineTotalPaise: 259800,
              costSnapshotPaise: 90000,
              createdAt: now,
              updatedAt: now,
            });
            tx.objectStore('payments').put({
              id: 'pay-ret-1',
              billId: 'bill-ret-1',
              businessId: bId,
              method: 'cash',
              amountPaise: 259800,
              reference: '',
              createdAt: now,
              updatedAt: now,
            });
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          };
          req.onerror = () => reject(req.error);
        });
      },
      { bId: bizId },
    );

    // Area 3: Fast Billing Search with Hindi colour alias ('काला 8')
    await page.goto(`${TEST_ORIGIN}/bill`);
    const searchInput = page.getByLabel('Search by name, brand, size, colour, barcode...');
    await searchInput.fill('काला 8');
    await expect(page.getByText('Bata Runner', { exact: true }).last()).toBeVisible();
    await page.getByRole('button', { name: /8\s*₹1,299/ }).click();
    await expect(page.getByText('Added to bill: Bata Runner (₹1,299)')).toBeVisible();

    // Area 4: Product Details & Editing
    await page.goto(`${TEST_ORIGIN}/items`);
    await page.getByRole('link', { name: /Bata Runner/ }).click();
    await expect(page).toHaveURL(/\/items\/p-bata/);
    await expect(page.getByText('Sizes & prices')).toBeVisible();
    await page.getByRole('button', { name: 'Edit product' }).click();
    await page.locator('input[required]').fill('Bata Runner Pro');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Bata Runner Pro' })).toBeVisible();

    // Area 5: Returns & Voids (Save must succeed and show "Return saved", never fail silently)
    await page.goto(`${TEST_ORIGIN}/returns`);
    await page.getByRole('button', { name: /FIV-0001/ }).click();
    await page.getByLabel('Return qty').fill('1');
    await page.getByRole('button', { name: 'Process return' }).click();
    await expect(page.getByRole('heading', { name: 'Return saved' })).toBeVisible();
    await expect(page.getByText(/Bill FIV-0001: refunded ₹1,299/)).toBeVisible();
  });
});

