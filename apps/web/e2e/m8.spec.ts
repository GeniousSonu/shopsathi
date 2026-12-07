import { expect, test } from '@playwright/test';

test('M8: Process return restocks item and labels page generates QR', async ({ page }) => {
  await page.goto('/signup');
  await page.getByLabel('Shop name').fill('M8 Shop');
  await page.getByLabel('Your name').fill('Uncle');
  await page.getByLabel('Username').fill('unclem8');
  await page.getByLabel('Password (min 8 characters)').fill('secret1234');
  await page.getByRole('button', { name: 'Create new shop' }).click();
  await page.getByLabel('I have saved these recovery codes safely').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start billing' }).click();

  // Add item with stock 5
  await page.getByRole('link', { name: 'Items' }).click();
  await page.getByRole('link', { name: 'Add item' }).click();
  await page.getByLabel('Product name').fill('Plant Pot');
  await page.getByLabel('Selling price (₹)').fill('200');
  await page.getByLabel('Opening stock').fill('5');
  await page.getByLabel('Barcode').fill('8908888888881');
  await page.getByRole('button', { name: 'Save item' }).click();

  // Sell 1 -> stock becomes 4
  await page.getByRole('link', { name: 'Bill' }).click();
  await page.getByLabel('Type barcode or SKU').fill('8908888888881');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Payment' }).click();
  await page.getByRole('button', { name: 'Payment received' }).click();
  await expect(page.getByRole('heading', { name: 'Bill saved' })).toBeVisible();

  // Go to More -> Returns & Voids and return
  await page.getByRole('link', { name: 'More' }).click();
  await page.getByRole('link', { name: 'Returns & Voids' }).click();
  await page.getByRole('button', { name: /-D1-000001/ }).click();
  await page.getByRole('button', { name: 'Process return' }).click();
  await expect(page.getByText('Return recorded')).toBeVisible();

  // Stock is back to 5
  await page.getByRole('link', { name: 'Items' }).click();
  await expect(page.getByText('Stock: 5')).toBeVisible();

  // Labels page shows QR
  await page.getByRole('link', { name: 'More' }).click();
  await page.getByRole('link', { name: 'Barcode Labels' }).click();
  await expect(page.getByAltText('8908888888881')).toBeVisible();
});

