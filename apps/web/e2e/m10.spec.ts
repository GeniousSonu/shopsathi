import { expect, test } from '@playwright/test';
import { signupOwner } from './supabaseMock';

test('M10: Multi-business isolation with shared loyalty coins', async ({ page, context }) => {
  await signupOwner(page, context, { shopName: 'Shop A Shoes', username: 'unclem10' });

  // Add customer & earn 10 coins in Shop A
  await page.getByRole('link', { name: 'Customers' }).click();
  await page.getByRole('button', { name: 'Add customer' }).click();
  await page.getByLabel('Mobile number (10 digits)').fill('9876543211');
  await page.getByLabel('Name (optional)').fill('Meera');
  await page.getByRole('button', { name: 'Save customer' }).click();

  await page.getByRole('link', { name: 'Items' }).click();
  await page.getByRole('link', { name: 'Add item' }).click();
  await page.getByLabel('Product name').fill('Shoe A');
  await page.getByLabel('Selling price (₹)').fill('600');
  await page.getByLabel('Barcode').fill('111000111');
  await page.getByRole('button', { name: 'Save item' }).click();

  await page.getByRole('link', { name: 'Bill' }).click();
  await page.getByLabel('Type barcode or SKU').fill('111000111');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel('Customer (optional, phone or name)').fill('3211');
  await page.getByRole('button', { name: /Meera/ }).click();
  await page.getByRole('button', { name: 'Payment' }).click();
  await page.getByRole('button', { name: 'Payment received' }).click();

  // Add Shop B (Nursery)
  await page.getByRole('link', { name: 'More' }).click();
  await page.getByRole('link', { name: 'Businesses' }).click();
  await page.getByRole('button', { name: 'Add business' }).click();
  await page.getByLabel('Shop name').fill('Shop B Nursery');
  await page.getByRole('button', { name: 'Create business' }).click();
  await expect(page.getByText('Active')).toBeVisible();

  // Items in Shop B do NOT include Shoe A, but Meera's 10 coins ARE available
  await page.getByRole('link', { name: 'Items' }).click();
  await expect(page.getByText('Shoe A')).toHaveCount(0);
  await page.getByRole('link', { name: 'Customers' }).click();
  await expect(page.getByText('10 coins')).toBeVisible();
});
