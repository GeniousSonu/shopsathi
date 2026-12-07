import { expect, test } from '@playwright/test';

test('M11: Offline reports reconcile sales and record day close', async ({ page }) => {
  await page.goto('/signup');
  await page.getByLabel('Shop name').fill('M11 Shoes');
  await page.getByLabel('Your name').fill('Uncle');
  await page.getByLabel('Username').fill('unclem11');
  await page.getByLabel('Password (min 8 characters)').fill('secret1234');
  await page.getByRole('button', { name: 'Create new shop' }).click();
  await page.getByLabel('I have saved these recovery codes safely').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start billing' }).click();

  await page.getByRole('link', { name: 'Items' }).click();
  await page.getByRole('link', { name: 'Add item' }).click();
  await page.getByLabel('Product name').fill('Sandal M11');
  await page.getByLabel('Selling price (₹)').fill('500');
  await page.getByLabel('Barcode').fill('111999111');
  await page.getByRole('button', { name: 'Save item' }).click();

  await page.getByRole('link', { name: 'Bill' }).click();
  await page.getByLabel('Type barcode or SKU').fill('111999111');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Payment' }).click();
  await page.getByRole('button', { name: 'Payment received' }).click();

  await page.getByRole('link', { name: 'More' }).click();
  await page.getByRole('link', { name: 'Reports & Day Close' }).click();
  await expect(page.getByText('₹500').first()).toBeVisible();
  await expect(page.getByText('Expected cash: ₹500')).toBeVisible();

  await page.getByLabel('Counted cash (₹)').fill('480');
  await page.getByRole('button', { name: 'Close day' }).click();
  await expect(page.getByText('Difference: -₹20')).toBeVisible();
});

