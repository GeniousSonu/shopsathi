import { expect, test } from '@playwright/test';

test.describe('M16: WhatsApp Automation, OTP & Fallbacks', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('Settings > WhatsApp, offline OTP fallback to Manager PIN, and 360px layout', async ({
    page,
    context,
  }) => {
    const suffix = Date.now().toString().slice(-5);
    await page.goto('/signup');
    await context.setOffline(true);
    await page.getByLabel('Shop name').fill('WA Shop');
    await page.getByLabel('Your name').fill('Owner');
    await page.getByLabel('Username').fill(`waowner${suffix}`);
    await page.getByLabel('Password (min 8 characters)').fill('secret1234');
    await page.getByRole('button', { name: 'Create new shop' }).click();
    await page.getByLabel('I have saved these recovery codes safely').check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Start billing' }).click();
    await context.setOffline(false);

    // Go to Settings > WhatsApp
    await page.getByRole('link', { name: 'More' }).click();
    await page.getByRole('link', { name: 'Settings' }).click();

    await expect(page.getByRole('heading', { name: 'WhatsApp Automation' })).toBeVisible();
    await expect(
      page.getByText(/This uses an unofficial connection\. Use a separate shop number\./),
    ).toBeVisible();

    // Switch coin redemption check to WhatsApp OTP
    await page.getByLabel('Coin redemption check').selectOption('whatsapp_otp');

    const overflowSettings = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflowSettings).toBe(false);

    // Add item worth ₹600 so customer earns 10 coins
    await page.getByRole('link', { name: 'Items' }).click();
    await page.getByRole('link', { name: 'Add item' }).click();
    await page.getByLabel('Product name').fill('Leather Shoe');
    await page.getByLabel('Selling price (₹)').fill('600');
    await page.getByLabel('Opening stock').fill('10');
    await page.getByLabel('Barcode').fill('8901600000001');
    await page.getByRole('button', { name: 'Save item' }).click();

    // Add customer with consent
    await page.getByRole('link', { name: 'Customers' }).click();
    await page.getByRole('button', { name: 'Add customer' }).click();
    await page.getByLabel('Mobile number (10 digits)').fill('9876543210');
    await page.getByLabel('Name (optional)').fill('Ramesh');
    await page.getByRole('button', { name: 'Save customer' }).click();

    // Bill 1: earn 10 coins
    await page.getByRole('link', { name: 'Bill' }).click();
    await page.getByLabel('Type barcode or SKU').fill('8901600000001');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.locator('#bill-customer-lookup').fill('9876543210');
    await page.getByRole('button', { name: /Ramesh/i }).click();
    await page.getByRole('button', { name: 'Payment' }).click();
    await page.getByRole('button', { name: 'Payment received' }).click();
    await expect(page.getByRole('heading', { name: 'Bill saved' })).toBeVisible();
    await page.getByRole('button', { name: 'New bill' }).click();

    // Go offline and redeem coins: OTP must fall back to Manager PIN automatically
    await context.setOffline(true);
    await page.getByLabel('Type barcode or SKU').fill('8901600000001');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.locator('#bill-customer-lookup').fill('9876543210');
    await page.getByRole('button', { name: /Ramesh/i }).click();
    await page.locator('#bill-redeem-coins').fill('5');
    await page.getByRole('button', { name: 'Payment' }).click();

    // Automatic fallback to Manager/Owner PIN dialog (never blocks sale)
    await expect(page.getByLabel('Manager / Owner PIN or password')).toBeVisible();
    await context.setOffline(false);
  });

  test('Owner Forgot Password WhatsApp OTP recovery UI renders cleanly at 360px', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await expect(page.getByRole('heading', { name: 'Owner password recovery' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send WhatsApp OTP' })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  });
});

