import { expect, test } from '@playwright/test';
import { signupOwner } from './supabaseMock';

test('M3: Add product with barcode, search offline, bulk-add size, and block duplicate barcode', async ({
  page,
  context,
}) => {
  await signupOwner(page, context, { shopName: 'Station Shoes', username: 'unclem3' });

  // Navigate to Items
  await page.getByRole('link', { name: 'Items' }).click();
  await page.getByRole('link', { name: 'Add item' }).click();

  // Add first variant + bulk add another size
  await page.getByLabel('Product name').fill('Bata Comfit Sandal');
  await page.getByLabel('Brand').fill('Bata');
  await page.getByLabel('Size').fill('7');
  await page.getByLabel('MRP (₹)').fill('700');
  await page.getByLabel('Selling price (₹)').fill('600');
  await page.getByLabel('Opening stock').fill('10');
  await page.getByLabel('Barcode').fill('8901111111111');
  await expect(page.getByLabel('Barcode')).toHaveValue('8901111111111');
  await page.getByRole('button', { name: 'Save & add another size' }).click();
  await expect(page.getByLabel('Size')).toHaveValue('');

  // Failure path: duplicate barcode blocked
  await page.getByLabel('Barcode').fill('8901111111111');
  await page.getByLabel('Size').fill('8');
  await page.getByRole('button', { name: 'Save item' }).click();
  await expect(page.getByRole('alert')).toContainText('already exists');

  // Fix barcode and save
  await page.getByLabel('Barcode').fill('8901111111112');
  await page.getByRole('button', { name: 'Save item' }).click();

  // Verify both appear on Items list and search works
  await expect(page.getByText('Bata Comfit Sandal')).toHaveCount(2);
  await page.getByLabel('Search name, brand, size, barcode...').fill('8901111111112');
  await expect(page.getByText('Bata Comfit Sandal')).toHaveCount(1);
});
