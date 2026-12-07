import { expect, test } from '@playwright/test';

test('M5: Offline 30-second POS bill with qty, hold/resume, and split payment', async ({
  page,
  context,
}) => {
  // Sign up & onboard
  await page.goto('/signup');
  await page.getByLabel('Shop name').fill('M5 Shoes');
  await page.getByLabel('Your name').fill('Uncle');
  await page.getByLabel('Username').fill('unclem5');
  await page.getByLabel('Password (min 8 characters)').fill('secret1234');
  await page.getByRole('button', { name: 'Create new shop' }).click();
  await page.getByLabel('I have saved these recovery codes safely').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('yourname@upi').fill('uncle@upi');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start billing' }).click();

  // Add item
  await page.getByRole('link', { name: 'Items' }).click();
  await page.getByRole('link', { name: 'Add item' }).click();
  await page.getByLabel('Product name').fill('Bata Shoe');
  await page.getByLabel('Selling price (₹)').fill('600');
  await page.getByLabel('Opening stock').fill('10');
  await page.getByLabel('Barcode').fill('8905555555555');
  await page.getByRole('button', { name: 'Save item' }).click();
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
  await expect(page.getByText('M5 Shoes')).toBeVisible();
  await expect(page.getByText('₹1,200').first()).toBeVisible();
});
