import { expect, test } from '@playwright/test';
import { signupOwner } from './supabaseMock';
import { openSection } from './nav';

test('M11: Offline reports reconcile sales and record day close', async ({ page, context }) => {
  await signupOwner(page, context, { shopName: 'M11 Shoes', username: 'unclem11' });

  await page.getByRole('link', { name: 'Items' }).click();
  await page.getByRole('link', { name: 'Add item' }).click();
  await page.getByLabel('Product name').fill('Sandal M11');
  await page.getByLabel('Selling price (₹)').fill('500');
  await page.getByLabel('Barcode').fill('111999111');
  await page.getByRole('button', { name: 'Save item' }).click();

  await page.getByRole('link', { name: 'Bill', exact: true }).click();
  await page.getByLabel('Type barcode or SKU').fill('111999111');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Payment' }).click();
  await page.getByRole('button', { name: 'Payment received' }).click();

  await openSection(page, '/reports');
  await expect(page.getByText('₹500').first()).toBeVisible();
  await expect(page.getByText('Expected cash: ₹500')).toBeVisible();

  await page.getByLabel('Counted cash (₹)').fill('480');
  await page.getByRole('button', { name: 'Close day' }).click();
  await expect(page.getByText('Difference: -₹20')).toBeVisible();
});
