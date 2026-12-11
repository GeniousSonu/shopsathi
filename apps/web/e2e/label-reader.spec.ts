import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { attachSupabaseMocks, type MockServerState } from './supabaseMock';
import { openSection } from './nav';

test.use({
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

async function createLabelPngBuffer(page: import('@playwright/test').Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 440;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText('BATA', 60, 80);
    ctx.font = '28px sans-serif';
    ctx.fillText('Model: Runner Sports', 60, 140);
    ctx.fillText('Size: UK 8', 60, 195);
    ctx.fillText('Colour: Black', 60, 250);
    ctx.font = 'bold 32px sans-serif';
    ctx.fillText('M.R.P. Rs. 799.00', 60, 315);
    ctx.font = '30px sans-serif';
    ctx.fillText('8901234567890', 60, 375);
    return canvas.toDataURL('image/png');
  });
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  return Buffer.from(base64, 'base64');
}

test.describe('Label Reader: on-device OCR, privacy, same-model-new-size, offline fallback', () => {
  test('on-device label scan pre-fills form without network leaks, preserves user-typed fields, and supports same-model-new-size', async ({
    context,
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const state: MockServerState = { users: new Map() };
    await attachSupabaseMocks(context, state);

    await page.goto('/signup');
    await page.getByLabel('Shop name').fill('Label Shoe Shop');
    await page.getByLabel('Your name').fill('Test Owner');
    await page.getByLabel('Email', { exact: true }).fill('owner@example.com');
    await page.getByLabel('Username').fill('labelowner');
    await page.locator('#signup-password').fill('secret1234');
    await page.locator('button[type="submit"]').click();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(page.getByRole('heading', { name: 'What kind of shop is this?' })).toBeVisible();
    await page.getByRole('button', { name: 'Shoe store' }).click();

    await page.getByRole('link', { name: 'Items' }).click();
    await page.getByRole('link', { name: 'Add item', exact: true }).click();

    const labelBuf = await createLabelPngBuffer(page);
    const labelPath = path.join(testInfo.outputPath(), 'shoe-label.png');
    fs.mkdirSync(path.dirname(labelPath), { recursive: true });
    fs.writeFileSync(labelPath, labelBuf);

    // Network privacy audit during OCR
    // The label reader must run fully on-device: no third-party OCR/vision service may be
    // contacted, and the scanned text must never appear in any request body. The app's own
    // Supabase backend keeps syncing in the background, which is expected and not a leak,
    // so only requests outside the app origin and the Supabase API surface are flagged.
    const SUPABASE_API_PATHS = [
      '/rest/v1/',
      '/auth/v1/',
      '/functions/v1/',
      '/storage/v1/',
      '/realtime/v1/',
    ];
    const thirdPartyRequests: string[] = [];
    const leakedPayloads: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      const isLocal =
        url.startsWith('http://localhost') ||
        url.startsWith('http://127.0.0.1') ||
        url.startsWith('data:') ||
        url.startsWith('blob:');
      const isOwnBackend = SUPABASE_API_PATHS.some((p) => url.includes(p));
      if (!isLocal && !isOwnBackend) {
        thirdPartyRequests.push(url);
      }
      const body = req.postData() ?? '';
      if (/8901234567890|Runner Sports/i.test(body)) {
        leakedPayloads.push(url);
      }
    });

    await page.getByRole('button', { name: 'Scan label' }).click();
    await expect(page.getByRole('dialog', { name: 'Scan label' })).toBeVisible();
    await page.locator('[data-testid="label-gallery-input"]').setInputFiles(labelPath);

    // Wait for modal to close after on-device OCR completes
    await expect(page.getByRole('dialog', { name: 'Scan label' })).toHaveCount(0, {
      timeout: 15000,
    });

    expect(thirdPartyRequests).toEqual([]);
    expect(leakedPayloads).toEqual([]);

    // Fields are suggested & editable, not auto-saved
    await expect(page.getByLabel('Brand')).toHaveValue('Bata');
    await expect(page.getByLabel('Size')).toHaveValue('UK 8');
    await expect(page.getByLabel('MRP (₹)')).toHaveValue('799');
    await expect(page.getByLabel('Selling price (₹)')).toHaveValue('799');
    await expect(page.getByLabel('Barcode')).toHaveValue('8901234567890');
    await expect(page.getByText('Suggested').first()).toBeVisible();

    // Clear suggestions works
    await page.getByRole('button', { name: 'Clear suggestions' }).click();
    await expect(page.getByLabel('Brand')).toHaveValue('');

    // User-typed field is never overwritten by subsequent scan
    await page.getByLabel('Product name').fill('My Custom Name');
    await page.getByRole('button', { name: 'Scan label' }).click();
    await page.locator('[data-testid="label-gallery-input"]').setInputFiles(labelPath);
    await expect(page.getByRole('dialog', { name: 'Scan label' })).toHaveCount(0, {
      timeout: 15000,
    });
    await expect(page.getByLabel('Product name')).toHaveValue('My Custom Name');
    await expect(page.getByLabel('Brand')).toHaveValue('Bata');

    // Same model, new size mode keeps model/brand/price and clears size/barcode
    await page.getByRole('button', { name: 'Same model, new size' }).click();
    await page.getByRole('button', { name: 'Save item' }).click();
    await expect(page.getByLabel('Product name')).toHaveValue('My Custom Name');
    await expect(page.getByLabel('Brand')).toHaveValue('Bata');
    await expect(page.getByLabel('Size')).toHaveValue('');
    await expect(page.getByLabel('Barcode')).toHaveValue('');

    // 360px horizontal overflow check
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasOverflow).toBe(false);

    // Settings > Label reader > Reset learned words
    await openSection(page, '/settings');
    await expect(page.getByRole('heading', { name: 'Label reader' })).toBeVisible();
    await page.getByRole('button', { name: 'Reset learned words' }).click();
    await expect(page.getByText('Learned words cleared')).toBeVisible();
  });

  test('shows friendly offline fallback when OCR assets are not cached yet', async ({
    context,
    page,
  }, testInfo) => {
    const state: MockServerState = { users: new Map() };
    await attachSupabaseMocks(context, state);

    await page.goto('/signup');
    await page.getByLabel('Shop name').fill('Offline Label Shop');
    await page.getByLabel('Your name').fill('Test Owner');
    await page.getByLabel('Email', { exact: true }).fill('owner@example.com');
    await page.getByLabel('Username').fill('offlabel');
    await page.locator('#signup-password').fill('secret1234');
    await page.locator('button[type="submit"]').click();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await page.getByRole('button', { name: 'Shoe store' }).click();

    await page.getByRole('link', { name: 'Items' }).click();
    await page.getByRole('link', { name: 'Add item', exact: true }).click();

    const labelBuf = await createLabelPngBuffer(page);
    const labelPath = path.join(testInfo.outputPath(), 'offline-label.png');
    fs.mkdirSync(path.dirname(labelPath), { recursive: true });
    fs.writeFileSync(labelPath, labelBuf);

    // Block /ocr/* requests to simulate offline uncached OCR assets
    await context.route('**/ocr/**', (route) => route.abort());

    await page.getByRole('button', { name: 'Scan label' }).click();
    await page.locator('[data-testid="label-gallery-input"]').setInputFiles(labelPath);
    await expect(
      page.getByText('Label reader is not ready yet. Enter details by hand.'),
    ).toBeVisible({ timeout: 10000 });
  });
});
