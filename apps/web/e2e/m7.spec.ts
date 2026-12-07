import { expect, test } from '@playwright/test';

test('M7: Customer capture, coin earn, capped redemption, and public bill coin balance', async ({
  page,
}) => {
  await page.goto('/signup');
  await page.getByLabel('Shop name').fill('M7 Bazaar');
  await page.getByLabel('Your name').fill('Uncle');
  await page.getByLabel('Username').fill('unclem7');
  await page.getByLabel('Password (min 8 characters)').fill('secret1234');
  await page.getByRole('button', { name: 'Create new shop' }).click();
  await page.getByLabel('I have saved these recovery codes safely').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start billing' }).click();

  // Add ₹600 shoe
  await page.getByRole('link', { name: 'Items' }).click();
  await page.getByRole('link', { name: 'Add item' }).click();
  await page.getByLabel('Product name').fill('Shoe 600');
  await page.getByLabel('Selling price (₹)').fill('600');
  await page.getByLabel('Barcode').fill('8907777777771');
  await page.getByRole('button', { name: 'Save item' }).click();
  await expect(page.getByText('Shoe 600')).toBeVisible();

  // Add customer with invalid phone first (failure path), then valid phone
  await page.getByRole('link', { name: 'Customers' }).click();
  await page.getByRole('button', { name: 'Add customer' }).click();
  await page.getByLabel('Mobile number (10 digits)').fill('12345');
  await page.getByRole('button', { name: 'Save customer' }).click();
  await expect(page.getByRole('alert')).toContainText('10-digit');

  await page.getByLabel('Mobile number (10 digits)').fill('9876543210');
  await page.getByLabel('Name (optional)').fill('Sita Devi');
  await page.getByRole('button', { name: 'Save customer' }).click();
  await expect(page.getByText('Sita Devi')).toBeVisible();

  // Bill 1: ₹600 -> earns 10 coins
  await page.getByRole('link', { name: 'Bill' }).click();
  await page.getByLabel('Type barcode or SKU').fill('8907777777771');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel('Customer (optional, phone or name)').fill('3210');
  await page.getByRole('button', { name: /Sita Devi/ }).click();
  await page.getByRole('button', { name: 'Payment' }).click();
  await page.getByRole('button', { name: 'Payment received' }).click();
  await expect(page.getByRole('heading', { name: 'Bill saved' })).toBeVisible();

  // Public bill page shows 10 coins balance
  await page.getByRole('link', { name: 'View customer bill page' }).click();
  await expect(page.getByText('Your coin balance: 10')).toBeVisible();

  // Bill 2: ₹1,200 (qty 2), try redeeming 51 -> clamped to max 10
  await page.goto('/bill');
  await page.getByLabel('Type barcode or SKU').fill('8907777777771');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Increase quantity' }).click();
  await page.getByLabel('Customer (optional, phone or name)').fill('3210');
  await page.getByRole('button', { name: /Sita Devi/ }).click();
  await expect(page.getByLabel('Redeem coins (max 10)')).toBeVisible();
  await page.getByLabel('Redeem coins (max 10)').fill('51');
  await expect(page.getByLabel('Redeem coins (max 10)')).toHaveValue('10');
  await expect(page.getByText('₹1,190').first()).toBeVisible();
});

