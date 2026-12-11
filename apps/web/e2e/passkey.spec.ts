import { expect, test } from '@playwright/test';
import { attachSupabaseMocks, type MockServerState } from './supabaseMock';
import { logOut } from './nav';

test.describe('Part B: Passkey quick login & offline quick unlock (Virtual Authenticator)', () => {
  test('registers passkey, logs in without username, and unlocks offline preserving cart', async ({
    page,
    context,
  }) => {
    const cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });

    const state: MockServerState = { users: new Map() };
    await attachSupabaseMocks(context, state);

    let storedCredId = '';
    await context.route('**/functions/v1/passkey_register_options', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          options: {
            challenge: 'dGVzdC1yZWdpc3Rlci1jaGFsbGVuZ2UtMTIzNDU2',
            rp: { name: 'Tillivo', id: 'localhost' },
            user: { id: 'dXNlci0x', name: 'pkowner', displayName: 'PK Owner' },
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
            authenticatorSelection: {
              authenticatorAttachment: 'platform',
              residentKey: 'required',
              userVerification: 'required',
            },
          },
        }),
      });
    });

    await context.route('**/functions/v1/passkey_register_verify', async (route) => {
      const body = route.request().postDataJSON() as { response: { id: string } };
      storedCredId = body.response.id;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ verified: true, credentialId: storedCredId }),
      });
    });

    await context.route('**/functions/v1/passkey_login_options', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          options: {
            challenge: 'dGVzdC1sb2dpbi1jaGFsbGVuZ2UtMTIzNDU2Nzg',
            rpId: 'localhost',
            userVerification: 'required',
          },
        }),
      });
    });

    await context.route('**/functions/v1/passkey_login_verify', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          verified: true,
          tokenHash: 'mock-otp-hash',
          email: 'pkowner@tillivo.internal',
          userId: '00000000-0000-4000-8000-000000000001',
          orgId: '00000000-0000-4000-8000-000000000002',
          role: 'owner',
        }),
      });
    });

    await context.route('**/auth/v1/verify*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access_token: 'mock-pk-jwt',
          token_type: 'bearer',
          expires_in: 3600,
          refresh_token: 'mock-pk-refresh',
          user: { id: '00000000-0000-4000-8000-000000000001' },
        }),
      });
    });

    await page.goto('/signup');
    await page.getByLabel('Shop name').fill('PK Shop');
    await page.getByLabel('Your name').fill('Test Owner');
    await page.getByLabel('Email', { exact: true }).fill('owner@example.com');
    await page.getByLabel('Username').fill('pkowner');
    await page.locator('#signup-password').fill('secret1234');
    await page.locator('button[type="submit"]').click();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await page.getByRole('button', { name: 'Shoe store' }).click();

    // One-time passkey prompt card appears on BillPage
    await expect(
      page.getByText('Log in faster with your fingerprint or screen lock'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Enable' }).click();
    await expect(page.getByText('Log in faster with your fingerprint or screen lock')).toHaveCount(
      0,
    );

    // Add an item so we can verify cart preservation across quick unlock
    await page.getByRole('link', { name: 'Items', exact: true }).click();
    await page.getByRole('link', { name: 'Add item', exact: true }).click();
    await page.getByLabel('Product name').fill('PK Sneaker');
    await page.getByLabel('Selling price (₹)').fill('599');
    await page.getByLabel('Barcode').fill('8909998887771');
    await page.getByRole('button', { name: 'Save item' }).click();
    await page.getByRole('button', { name: 'Skip' }).click();

    // Logout & log back in WITHOUT username via passkey button
    await logOut(page);
    await expect(
      page.getByRole('button', { name: 'Log in with fingerprint or screen lock' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Log in with fingerprint or screen lock' }).click();
    await expect(page).toHaveURL(/\/bill/);

    // Put item in cart, trigger lock timeout (1 min), go offline, and unlock preserving cart
    await page.getByLabel('Type barcode or SKU').fill('8909998887771');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('PK Sneaker', { exact: true })).toBeVisible();

    await page.evaluate(() => {
      localStorage.setItem('tillivo:lock_timeout_minutes', '1');
      const realNow = Date.now;
      let offset = 0;
      Date.now = () => realNow() + offset;
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      offset = 90_000;
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await expect(page.getByRole('dialog', { name: 'Unlock Tillivo' })).toBeVisible();
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.getByRole('dialog', { name: 'Unlock Tillivo' })).toHaveCount(0);
    await expect(page.getByText('PK Sneaker', { exact: true })).toBeVisible();
  });
});
