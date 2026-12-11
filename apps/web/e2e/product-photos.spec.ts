import { expect, test } from '@playwright/test';
import { attachSupabaseMocks, type MockServerState } from './supabaseMock';
import { openSection } from './nav';

test.use({
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

test.describe('Product photos: live camera, offline saving, thumbnails, and 360px layout', () => {
  test('live camera capture, retake, use photo, and thumbnail in Items list + 360px overflow', async ({
    context,
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const state: MockServerState = { users: new Map() };
    await attachSupabaseMocks(context, state);

    await page.goto('/signup');
    await page.getByLabel('Shop name').fill('Photo Shop');
    await page.getByLabel('Your name').fill('Test Owner');
    await page.getByLabel('Email', { exact: true }).fill('owner@example.com');
    await page.getByLabel('Username').fill('photoowner');
    await page.locator('#signup-password').fill('secret1234');
    await page.locator('button[type="submit"]').click();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(page.getByRole('heading', { name: 'What kind of shop is this?' })).toBeVisible();
    await page.getByRole('button', { name: 'Shoe store' }).click();

    await page.getByRole('link', { name: 'Items' }).click();
    await page.getByRole('link', { name: 'Add item', exact: true }).click();

    await page.getByRole('button', { name: 'Add photo' }).click();
    await expect(page.getByRole('dialog', { name: 'Add photo' })).toBeVisible();

    // Wait for fake video stream frames and snap
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Take photo' }).click();
    await expect(page.getByRole('button', { name: 'Retake' })).toBeVisible();
    await page.getByRole('button', { name: 'Retake' }).click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Take photo' }).click();

    const t0 = Date.now();
    await page.getByRole('button', { name: 'Use photo' }).click();
    await expect(page.getByRole('dialog', { name: 'Add photo' })).toHaveCount(0);
    const usePhotoMs = Date.now() - t0;
    expect(usePhotoMs).toBeLessThan(3000);

    await page.getByLabel('Product name').fill('Camera Sandal');
    await page.getByLabel('Selling price (₹)').fill('599');
    await page.getByRole('button', { name: 'Save item' }).click();

    await expect(page.getByText('Camera Sandal')).toBeVisible();
    await expect(page.locator('img[alt="Camera Sandal"]')).toBeVisible();

    // 360px horizontal overflow check
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasOverflow).toBe(false);

    // Owner Settings > Storage card visible
    await openSection(page, '/settings');
    await expect(page.getByText(/Photos: .* MB of 100 MB/)).toBeVisible();
  });

  test('offline capture saves locally and appears in Items list with no sync wording', async ({
    context,
    page,
  }) => {
    const state: MockServerState = { users: new Map() };
    await attachSupabaseMocks(context, state);

    await page.goto('/signup');
    await page.getByLabel('Shop name').fill('Offline Photo Shop');
    await page.getByLabel('Your name').fill('Test Owner');
    await page.getByLabel('Email', { exact: true }).fill('owner@example.com');
    await page.getByLabel('Username').fill('offphoto');
    await page.locator('#signup-password').fill('secret1234');
    await page.locator('button[type="submit"]').click();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await page.getByRole('button', { name: 'Shoe store' }).click();

    await context.setOffline(true);
    await page.getByRole('link', { name: 'Items' }).click();
    await page.getByRole('link', { name: 'Add item', exact: true }).click();
    await page.getByRole('button', { name: 'Add photo' }).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Take photo' }).click();
    await page.getByRole('button', { name: 'Use photo' }).click();

    await page.getByLabel('Product name').fill('Offline Shoe');
    await page.getByLabel('Selling price (₹)').fill('799');
    await page.getByRole('button', { name: 'Save item' }).click();

    await expect(page.getByText('Offline Shoe')).toBeVisible();
    await expect(page.locator('img[alt="Offline Shoe"]')).toBeVisible();
    await expect(page.getByText(/uploading/i)).toHaveCount(0);
  });
});
