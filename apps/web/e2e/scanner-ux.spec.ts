import { expect, test } from '@playwright/test';
import { signupOwner } from './supabaseMock';

test.use({
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

test.describe('Scanner UX: Add Product barcode/QR scan & Billing single-shot scan states', () => {
  test('Add Product shows Scan button on mobile and fills barcode; Billing closes the scanner after a match with clear feedback', async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await signupOwner(page, context, { shopName: 'Scanner Shop', username: 'scanowner' });

    // 1. Add Product: Scan button visible next to Barcode on 360px mobile
    await page.getByRole('link', { name: 'Items', exact: true }).click();
    await page.getByRole('link', { name: 'Add item', exact: true }).click();

    const scanBtn = page.getByRole('button', { name: 'Scan', exact: true });
    await expect(scanBtn).toBeVisible();
    await scanBtn.click();

    await expect(page.getByRole('dialog', { name: 'Scan barcode' })).toBeVisible();
    await expect(page.getByTestId('scanner-status-pill')).toHaveText('Ready to scan');

    await page.getByLabel('Or type barcode / quick code').fill('8901112223334');
    await page.getByRole('button', { name: 'Use code' }).click();

    await expect(page.getByRole('dialog', { name: 'Scan barcode' })).toHaveCount(0);
    await expect(page.getByLabel('Barcode')).toHaveValue('8901112223334');
    await expect(page.getByText('Scanned code: 8901112223334')).toBeVisible();

    await page.getByLabel('Product name').fill('Scan Test Sneaker');
    await page.getByLabel('Selling price (₹)').fill('499');
    await page.getByRole('button', { name: 'Save item' }).click();
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect(page.getByText('Scan Test Sneaker')).toBeVisible();

    // 2. Billing: scan pauses camera, adds item, shows confirmation, allows Scan next item & handles Not Found
    await page.getByRole('link', { name: 'Bill', exact: true }).click();
    await page.getByRole('button', { name: 'Scan barcode' }).click();

    await expect(page.getByTestId('scanner-status-pill')).toHaveText('Ready to scan');
    await page.getByLabel('Or type barcode / quick code').fill('8901112223334');
    await page.getByRole('button', { name: 'Use code' }).click();

    // Single-shot (the default on Billing): the modal closes right away so the live camera
    // stops and the same code cannot be scanned twice, and the cart shows what was added.
    await expect(page.getByRole('dialog', { name: 'Scan barcode' })).toHaveCount(0);
    await expect(page.locator('dialog video, [role="dialog"] video')).toHaveCount(0);
    await expect(page.getByRole('status')).toContainText('Added to bill: Scan Test Sneaker');

    // User manually restarts scanning for the next item
    await page.getByRole('button', { name: 'Scan next item' }).click();
    await expect(page.getByTestId('scanner-status-pill')).toHaveText('Ready to scan');

    // Unknown barcode shows Product not found card
    await page.getByLabel('Or type barcode / quick code').fill('9999999999999');
    await page.getByRole('button', { name: 'Use code' }).click();
    await expect(page.getByTestId('scanner-status-pill')).toHaveText('Product not found');
    await expect(page.getByTestId('scanner-not-found-card')).toContainText('9999999999999');

    await page
      .getByTestId('scanner-not-found-card')
      .getByRole('button', { name: 'Close scanner' })
      .click();
    await expect(page.getByRole('dialog', { name: 'Scan barcode' })).toHaveCount(0);

    // Cart has exactly 1x Scan Test Sneaker (no duplicate scan)
    await expect(page.getByRole('button', { name: 'Remove item' })).toHaveCount(1);
    await expect(page.getByText('8901112223334')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  });
});
