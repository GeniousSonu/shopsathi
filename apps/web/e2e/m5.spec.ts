import { expect, test } from '@playwright/test';
import { signupOwner } from './supabaseMock';

test('M5: Offline 30-second POS bill with qty, hold/resume, and split payment', async ({
  page,
  context,
}) => {
  await signupOwner(page, context, { shopName: 'M5 Shoes', username: 'unclem5' });

  // Add item
  await page.getByRole('link', { name: 'Items' }).click();
  await page.getByRole('link', { name: 'Add item' }).click();
  await page.getByLabel('Product name').fill('Bata Shoe');
  await page.getByLabel('Selling price (₹)').fill('600');
  await page.getByLabel('Opening stock').fill('10');
  await page.getByLabel('Barcode').fill('8905555555555');
  await page.getByRole('button', { name: 'Save item' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByText('Bata Shoe')).toBeVisible();

  // Go offline and complete a bill
  await context.setOffline(true);
  await page.getByRole('link', { name: 'Bill' }).click();
  await page.getByLabel('Type barcode or SKU').fill('8905555555555');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('₹600').first()).toBeVisible();

  // Increase qty to 2 (₹1,200)
  await page.getByRole('button', { name: 'Increase quantity' }).click();
  await expect(page.getByText('₹1,200').first()).toBeVisible();

  // Hold and resume
  await page.getByRole('button', { name: 'Hold' }).click();
  await expect(page.getByText(/Scan an item/)).toBeVisible();
  await page.getByRole('button', { name: 'Held (1)' }).click();
  await page.getByRole('button', { name: /Bata Shoe/ }).click();
  await expect(page.getByText('₹1,200').first()).toBeVisible();

  // Payment: Split Cash + UPI
  await page.getByRole('button', { name: 'Payment' }).click();
  await page.getByRole('button', { name: 'Cash + UPI' }).click();
  await page.getByLabel('Cash part (₹)').fill('500');
  await expect(page.getByText(/UPI part: ₹700/)).toBeVisible();
  await page.getByRole('button', { name: 'Payment received' }).click();

  // Done screen + Public bill page
  await expect(page.getByRole('heading', { name: 'Bill saved' })).toBeVisible();
  await expect(page.getByText(/-D1-000001/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Print' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'WhatsApp' })).toBeVisible();
  await page.getByRole('link', { name: 'View customer bill page' }).click();
  // Wait for the public bill route before asserting, otherwise the app shell (which also
  // shows the shop name in its header and sidebar) is still mounted and the match is ambiguous.
  await expect(page).toHaveURL(/\/b\//);
  await expect(page.getByRole('heading', { level: 1, name: 'M5 Shoes' })).toBeVisible();
  await expect(page.getByText('₹1,200').first()).toBeVisible();
});
