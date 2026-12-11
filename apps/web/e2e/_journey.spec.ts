import { test, type Page } from '@playwright/test';
import { attachSupabaseMocks, type MockServerState } from './supabaseMock';

const OUT = '/tmp/claude-1001/s/242054612984/scratchpad/journey';
let n = 0;
async function shot(page: Page, name: string, project: string) {
  n += 1;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${project}/${String(n).padStart(2, '0')}-${name}.png`, fullPage: true });
}
async function tryStep(label: string, fn: () => Promise<void>) {
  try { await fn(); } catch (e) { console.log(`STEP FAILED: ${label}: ${(e as Error).message.split('\n')[0]}`); }
}

test('journey', async ({ page, context }, info) => {
  n = 0;
  const p = info.project.name;
  const state: MockServerState = { users: new Map() };
  await attachSupabaseMocks(context, state);
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)); });

  await page.goto('/');
  await shot(page, 'landing', p);
  await page.goto('/signup');
  await shot(page, 'signup', p);
  await page.getByLabel('Shop name').fill('Ravi Footwear');
  await page.getByLabel('Your name').fill('Ravi Kumar');
  await page.getByLabel('Email', { exact: true }).fill('ravi@example.com');
  await page.getByLabel('Username').fill('ravi');
  await page.locator('#signup-password').fill('secret1234');
  await page.locator('button[type="submit"]').click();
  await page.getByRole('button', { name: 'Skip for now' }).waitFor();
  await shot(page, 'verify-email', p);
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await page.getByRole('button', { name: 'Shoe store' }).waitFor();
  await shot(page, 'onboarding', p);
  await page.getByRole('button', { name: 'Shoe store' }).click();
  await page.waitForURL(/\/bill/);
  await shot(page, 'bill-empty', p);

  await tryStep('settings', async () => {
    await page.goto('/settings#set-upi');
    await shot(page, 'settings', p);
    const upi = page.getByLabel(/UPI ID/i).first();
    await upi.fill('ravi@okaxis');
    await page.getByRole('button', { name: /^Save/ }).first().click();
    await page.waitForTimeout(500);
  });

  for (const [name, price, code] of [['Running Shoe', '1299', '8901234567894'], ['Leather Sandal', '499', '8901234567801']] as const) {
    await tryStep(`add ${name}`, async () => {
      await page.goto('/items/new');
      if (name === 'Running Shoe') await shot(page, 'add-item', p);
      await page.getByLabel('Product name').fill(name);
      await page.getByLabel('Selling price (₹)').fill(price);
      await page.getByLabel('Opening stock').fill('10');
      await page.getByLabel('Barcode').fill(code);
      await page.getByRole('button', { name: 'Save item' }).click();
      if (name === 'Running Shoe') await shot(page, 'after-save', p);
      await page.getByRole('button', { name: 'Skip' }).click();
      await page.waitForTimeout(300);
    });
  }
  await page.goto('/items');
  await shot(page, 'items', p);

  await tryStep('customer', async () => {
    await page.goto('/customers');
    await shot(page, 'customers-empty', p);
    await page.getByRole('button', { name: 'Add customer' }).click();
    await page.getByLabel('Mobile number (10 digits)').fill('9876543210');
    await page.getByLabel('Name (optional)').fill('Sita Devi');
    await shot(page, 'customer-form', p);
    await page.getByRole('button', { name: 'Save customer' }).click();
    await page.getByText('Sita Devi').first().waitFor();
  });

  await page.goto('/bill');
  await shot(page, 'bill-with-items', p);
  await tryStep('cart', async () => {
    for (const code of ['8901234567894', '8901234567801']) {
      await page.getByLabel('Type barcode or SKU').fill(code);
      await page.getByRole('button', { name: 'Add', exact: true }).click();
    }
    await page.getByLabel('Customer (optional, phone or name)').fill('3210');
    await page.getByRole('button', { name: /Sita Devi/ }).click();
    await shot(page, 'cart', p);
    await page.getByRole('button', { name: 'Payment' }).click();
    await page.getByRole('button', { name: '₹2,000' }).click();
    await shot(page, 'payment-cash', p);
    await page.getByLabel('Cash received (₹)').fill('1500');
    await shot(page, 'payment-cash-short', p);
    await page.getByRole('button', { name: '₹2,000' }).click();
    await page.getByRole('button', { name: 'UPI', exact: true }).click();
    await shot(page, 'payment-upi', p);
    await page.getByRole('button', { name: 'Cash', exact: true }).click();
    await page.getByRole('button', { name: '₹2,000' }).click();
    await page.getByRole('button', { name: 'Payment received' }).click();
    await page.getByRole('heading', { name: 'Bill saved' }).waitFor();
    await shot(page, 'done', p);
    await page.getByRole('button', { name: 'QR code' }).click();
    await shot(page, 'done-qr', p);
    await page.getByRole('button', { name: 'New bill' }).click();
    // walk-in bill to see the number box
    await page.getByLabel('Type barcode or SKU').fill('8901234567801');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('button', { name: 'Payment' }).click();
    await page.getByRole('button', { name: 'Payment received' }).click();
    await page.getByRole('heading', { name: 'Bill saved' }).waitFor();
    await page.getByLabel("Customer's WhatsApp number").fill('12345');
    await page.getByRole('button', { name: 'WhatsApp', exact: true }).click();
    await shot(page, 'done-walkin-invalid', p);
    await page.getByRole('button', { name: 'New bill' }).click();
    await shot(page, 'bill-recent', p);
    await page.getByRole('button', { name: /Sita Devi/ }).click();
    await shot(page, 'reopened', p);
    await page.getByRole('link', { name: 'View customer bill page' }).click();
    await page.waitForTimeout(1500);
    await shot(page, 'public-bill', p);
  });

  for (const route of ['/customers', '/stock', '/reports', '/returns', '/more', '/staff', '/account', '/sync']) {
    await tryStep(route, async () => {
      await page.goto(route);
      await page.waitForTimeout(800);
      await shot(page, route.slice(1), p);
    });
  }
});
