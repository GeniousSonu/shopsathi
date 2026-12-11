import { expect, test } from '@playwright/test';
import { signupOwner } from './supabaseMock';

// M19: bill history, customer purchase history, and the item add / duplicate / delete flow.
test('History: one-tap save, saved barcode opens the item, new customer from billing, bills and purchases, delete frees the barcode', async ({
  page,
  context,
}) => {
  await signupOwner(page, context, { shopName: 'History Shoes', username: 'history1' });

  // A double tap on Save saves once and swaps the form for a "saved" card
  await page.getByRole('link', { name: 'Items' }).click();
  await page.getByRole('link', { name: 'Add item', exact: true }).click();
  await page.getByLabel('Product name').fill('Running Shoe');
  await page.getByLabel('Selling price (₹)').fill('1299');
  await page.getByLabel('Opening stock').fill('5');
  await page.getByLabel('Barcode', { exact: true }).fill('8901234567894');
  await page.getByRole('button', { name: 'Save item' }).dblclick();
  await expect(page.getByRole('heading', { name: 'Running Shoe saved' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save item' })).toHaveCount(0);

  // The same barcode again opens the saved item with everything filled in
  await page.getByRole('button', { name: 'Add another item' }).click();
  await expect(page.getByLabel('Product name')).toHaveValue('');
  await page.getByLabel('Barcode', { exact: true }).fill('8901234567894');
  await expect(page.getByText('Already saved:')).toBeVisible();
  await page.getByRole('button', { name: 'Edit this item' }).click();
  await expect(page).toHaveURL(/\/items\/[^/?]+\?edit=/);
  const editor = page.getByRole('dialog', { name: 'Edit' });
  await expect(editor.getByLabel('Price', { exact: true })).toHaveValue('1299');
  await expect(editor.getByLabel('Barcode')).toHaveValue('8901234567894');
  await editor.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('link', { name: 'Items' }).click();
  await expect(page.getByRole('link', { name: /Running Shoe/ })).toHaveCount(1);

  // A new number typed at the bill is saved as a customer and attached to the bill
  await page.getByRole('link', { name: 'Bill', exact: true }).click();
  await page.getByLabel('Type barcode or SKU').fill('8901234567894');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel('Customer (optional, phone or name)').fill('98765 43210');
  await expect(page.getByText('New customer +919876543210')).toBeVisible();
  await page.locator('#bill-new-customer-name').fill('Sita Devi');
  await page.getByRole('button', { name: 'Save and add to bill' }).click();
  await expect(page.getByText('Sita Devi')).toBeVisible();
  await page.getByRole('button', { name: 'Payment' }).click();
  await page.getByRole('button', { name: 'UPI', exact: true }).click();
  await page.getByRole('button', { name: 'Payment received' }).click();
  await expect(page.getByRole('heading', { name: 'Bill saved' })).toBeVisible();

  // Bills: today's summary, payment filter, search across all dates, full bill history
  await page.goto('/bills');
  await expect(page.getByText('1 bill · ₹1,299')).toBeVisible();
  await page.getByRole('button', { name: 'Cash', exact: true }).click();
  await expect(page.getByText('No bills in this period.')).toBeVisible();
  await page.getByRole('button', { name: 'All payments' }).click();
  await page.getByLabel('Bill no., customer name or phone').fill('43210');
  await expect(page.getByText('Showing matches from all dates.')).toBeVisible();
  await page.getByRole('link', { name: /Sita Devi/ }).click();
  await expect(page.getByText('Billed by Test Owner')).toBeVisible();
  await expect(page.getByText('Bill made by Test Owner')).toBeVisible();
  await expect(page.getByText('UPI ₹1,299').first()).toBeVisible();

  // The customer's profile shows the purchase, and the list finds her by any digits
  await page.getByRole('link', { name: /Sita Devi/ }).click();
  await expect(page.getByRole('heading', { name: 'Purchases' })).toBeVisible();
  await expect(page.getByText('Total spent')).toBeVisible();
  await expect(page.getByRole('link', { name: /1 item/ })).toBeVisible();
  await page.getByRole('link', { name: 'Customers' }).click();
  await page.getByLabel('Search phone or name...').fill('987 654');
  await expect(page.getByText(/Spent ₹1,299/)).toBeVisible();

  // Adding a saved number again points to the customer instead of renaming her
  await page.getByRole('button', { name: 'Add customer' }).click();
  await page.getByLabel('Mobile number (10 digits)').fill('9876543210');
  await expect(page.getByText('This number is already saved as Sita Devi.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save customer' })).toBeDisabled();

  // Deleting the item keeps it on old bills and frees its barcode for a new item
  await page.getByRole('link', { name: 'Items' }).click();
  await page.getByRole('link', { name: /Running Shoe/ }).click();
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Delete item' }).click();
  await expect(page.getByText(/Running Shoe deleted/)).toBeVisible();
  await page.getByRole('link', { name: 'Add item', exact: true }).click();
  await page.getByLabel('Product name').fill('Running Shoe Pro');
  await page.getByLabel('Barcode', { exact: true }).fill('8901234567894');
  await page.getByLabel('Selling price (₹)').fill('1499');
  await page.waitForTimeout(400);
  await expect(page.getByText('Already saved:')).toHaveCount(0);
  await page.getByRole('button', { name: 'Save item' }).click();
  await expect(page.getByRole('heading', { name: 'Running Shoe Pro saved' })).toBeVisible();
  await expect(page.getByText(/8901234567894/)).toBeVisible();

  await page.goto('/bills');
  await page.getByRole('link', { name: /Sita Devi/ }).click();
  await expect(page.getByText('Running Shoe', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Bill', exact: true }).click();
  await page.getByLabel('Type barcode or SKU').fill('8901234567894');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Running Shoe Pro').first()).toBeVisible();
});
