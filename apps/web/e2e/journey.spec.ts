import { expect, test } from '@playwright/test';
import { signupOwner } from './supabaseMock';

// M18: the whole first day of a new shop, from an empty shop to the customer opening
// their digital bill. Test browsers never fire `beforeinstallprompt`, so the checklist
// also shows the manual "Install the app" step (5 steps).
test('Journey: setup checklist, cash change, share bill with customer, recent bills, receipt page', async ({
  page,
  context,
}) => {
  // Never leave the test machine for wa.me; capture the URLs instead.
  await context.route('https://wa.me/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<title>WhatsApp</title>' }),
  );
  await signupOwner(page, context, { shopName: 'Journey Shoes', username: 'journey1' });

  // Brand-new shop: setup checklist + an empty state that points to adding items
  await expect(page.getByRole('heading', { name: 'Finish setup' })).toBeVisible();
  await expect(page.getByText('0 of 5 done')).toBeVisible();
  await expect(page.getByText('No items yet')).toBeVisible();

  await page.getByRole('link', { name: 'Add item', exact: true }).click();
  await expect(page).toHaveURL(/\/items\/new/);
  await page.getByLabel('Product name').fill('Running Shoe');
  await page.getByLabel('MRP (₹)').fill('1499');
  await page.getByLabel('Selling price (₹)').fill('1299');
  await page.getByLabel('Opening stock').fill('10');
  await page.getByLabel('Barcode').fill('8901234567894');
  await page.getByRole('button', { name: 'Save item' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByText('Running Shoe')).toBeVisible();

  await page.getByRole('link', { name: 'Customers' }).click();
  await page.getByRole('button', { name: 'Add customer' }).click();
  await page.getByLabel('Mobile number (10 digits)').fill('9876543210');
  await page.getByLabel('Name (optional)').fill('Sita Devi');
  await page.getByRole('button', { name: 'Save customer' }).click();
  await expect(page.getByText('Sita Devi')).toBeVisible();

  await page.getByRole('link', { name: 'Bill', exact: true }).click();
  await expect(page.getByText('1 of 5 done')).toBeVisible();

  // Cash: a short payment is blocked; a quick-cash amount shows the change to give back
  await page.getByLabel('Type barcode or SKU').fill('8901234567894');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel('Customer (optional, phone or name)').fill('3210');
  await page.getByRole('button', { name: /Sita Devi/ }).click();
  await page.getByRole('button', { name: 'Payment' }).click();
  await expect(page.getByText(/Added to bill/)).toHaveCount(0);
  await page.getByLabel('Cash received (₹)').fill('1000');
  await expect(page.getByText('₹299 short')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Payment received' })).toBeDisabled();
  await page.getByRole('button', { name: '₹1,500' }).click();
  await expect(page.getByText('Change to return: ₹201')).toBeVisible();
  await page.getByRole('button', { name: 'Payment received' }).click();

  // Done: change to give back, coins earned, one tap WhatsApp to the saved customer
  await expect(page.getByRole('heading', { name: 'Bill saved' })).toBeVisible();
  await expect(page.getByText('Give back ₹201 change')).toBeVisible();
  await expect(page.getByText('+21 coins')).toBeVisible();
  const [waCustomer] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('button', { name: 'Send on WhatsApp to Sita Devi' }).click(),
  ]);
  expect(waCustomer.url()).toContain('wa.me/919876543210');
  await waCustomer.close();
  await page.getByRole('button', { name: 'QR code' }).click();
  await expect(page.getByRole('img', { name: 'QR code that opens this bill' })).toBeVisible();

  // Walk-in bill: no UPI ID yet (the owner gets a shortcut), then send to a typed number
  await page.getByRole('button', { name: 'New bill' }).click();
  await page.getByLabel('Type barcode or SKU').fill('8901234567894');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Payment' }).click();
  await page.getByRole('button', { name: 'UPI', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'Add your UPI ID to show a payment QR' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cash', exact: true }).click();
  await page.getByRole('button', { name: 'Payment received' }).click();
  await expect(page.getByRole('heading', { name: 'Bill saved' })).toBeVisible();
  await page.getByLabel("Customer's WhatsApp number").fill('12345');
  await page.getByRole('button', { name: 'WhatsApp', exact: true }).click();
  await expect(page.getByText('Enter a valid 10-digit mobile number.')).toBeVisible();
  await page.getByLabel("Customer's WhatsApp number").fill('98765 01234');
  const [waTyped] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('button', { name: 'WhatsApp', exact: true }).click(),
  ]);
  expect(waTyped.url()).toContain('wa.me/919876501234');
  await waTyped.close();

  // Enter starts the next bill; the idle screen lists recent bills
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Recent bills' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Walk-in customer/ })).toBeVisible();
  await expect(page.getByText('3 of 5 done')).toBeVisible();

  // Reopen an earlier bill and open the customer's receipt page
  await page.getByRole('button', { name: /Sita Devi/ }).click();
  await expect(page.getByRole('heading', { name: 'Bill details' })).toBeVisible();
  await page.getByRole('link', { name: 'View customer bill page' }).click();
  await expect(page.getByRole('heading', { name: 'Journey Shoes' })).toBeVisible();
  await expect(page.getByText('1 × ₹1,299')).toBeVisible();
  await expect(page.getByText('Cash ₹1,299')).toBeVisible();
  await expect(page.getByText('You saved ₹200 on this bill')).toBeVisible();
  await expect(page.getByText('You earned 21 coins on this bill')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save PDF' })).toBeVisible();

  // UPI step: the checklist deep link lands on the focused UPI field
  await page.goto('/bill');
  await page.getByRole('link', { name: 'Add your UPI ID', exact: true }).click();
  await expect(page.getByLabel('UPI ID')).toBeFocused();
  await page.getByLabel('UPI ID').fill('journey@okaxis');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  await page.getByRole('link', { name: 'Bill', exact: true }).click();
  await expect(page.getByText('4 of 5 done')).toBeVisible();

  // Once the app is installed the install step drops out and setup is complete
  await page.evaluate(() =>
    localStorage.setItem('tillivo.pwa.installedAt', new Date().toISOString()),
  );
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Recent bills' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Finish setup' })).toHaveCount(0);

  // UPI payment now shows a QR for the exact amount
  await page.getByLabel('Type barcode or SKU').fill('8901234567894');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Payment' }).click();
  await page.getByRole('button', { name: 'UPI', exact: true }).click();
  await expect(page.getByRole('img', { name: 'UPI payment QR code' })).toBeVisible();
  await expect(page.getByText('Scan to pay ₹1,299')).toBeVisible();
});
