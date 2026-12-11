import { expect, test, type BrowserContext, type Route } from '@playwright/test';
import { attachSupabaseMocks, type MockServerState } from './supabaseMock';

const THIS_DEVICE = 'e2e-this-device';

/** Account-layer mocks: profile RPCs, the `account` Edge Function and device sessions. */
async function attachAccountMocks(context: BrowserContext, state: MockServerState) {
  const profile = {
    email: null as string | null,
    email_verified_at: null as string | null,
    phone: null as string | null,
    display_name: null as string | null,
  };
  let devices = [
    {
      id: 'ds-this',
      user_id: '',
      device_id: THIS_DEVICE,
      device_label: 'Chrome on Android',
      role: 'owner',
      created_at: new Date(Date.now() - 86400_000).toISOString(),
      last_seen_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 15 * 86400_000).toISOString(),
    },
    {
      id: 'ds-laptop',
      user_id: '',
      device_id: 'old-laptop',
      device_label: 'Edge on Windows',
      role: 'owner',
      created_at: new Date(Date.now() - 5 * 86400_000).toISOString(),
      last_seen_at: new Date(Date.now() - 3 * 3600_000).toISOString(),
      expires_at: new Date(Date.now() + 10 * 86400_000).toISOString(),
    },
  ];
  const active = () =>
    (state.activeEmail ? state.users.get(state.activeEmail) : undefined) ??
    Array.from(state.users.values())[0];
  const fullProfile = () => {
    const u = active();
    return {
      user_id: u?.id,
      org_id: u?.orgId,
      display_name: profile.display_name ?? u?.ownerName,
      username: u?.username,
      language: 'en',
      email: profile.email,
      email_verified_at: profile.email_verified_at,
      phone: profile.phone,
      avatar_url: null,
      created_at: '2026-12-01T10:00:00Z',
    };
  };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

  await context.route('**/rest/v1/rpc/get_my_profile', (route) => json(route, fullProfile()));
  await context.route('**/rest/v1/rpc/update_my_profile', (route) => {
    const body = route.request().postDataJSON() as { p_display_name?: string; p_phone?: string };
    if (body.p_display_name) profile.display_name = body.p_display_name;
    if (typeof body.p_phone === 'string')
      profile.phone = body.p_phone.replace(/[\s()-]/g, '') || null;
    return json(route, fullProfile());
  });
  await context.route('**/rest/v1/rpc/session_touch', (route) =>
    json(route, { ok: true, is_new: false, device_session_id: 'ds-this' }),
  );
  await context.route('**/rest/v1/device_sessions*', (route) =>
    json(
      route,
      devices.map((d) => ({ ...d, user_id: active()?.id })),
    ),
  );
  await context.route('**/rest/v1/profiles*user_id=in.*', (route) =>
    json(route, [
      { user_id: active()?.id, display_name: fullProfile().display_name, avatar_url: null },
    ]),
  );
  await context.route('**/rest/v1/rpc/revoke_other_device_sessions', (route) => {
    const before = devices.length;
    devices = devices.filter((d) => d.device_id === THIS_DEVICE);
    return json(route, before - devices.length);
  });
  await context.route('**/functions/v1/account', (route) => {
    const body = route.request().postDataJSON() as Record<string, string>;
    switch (body.action) {
      case 'send_email_code':
        profile.email = body.email ?? null;
        return json(route, { ok: true, cooldownSeconds: 60 });
      case 'verify_email_code':
        if (body.code !== '123456') {
          return json(route, { error: 'code_invalid', code: 'code_invalid', attemptsLeft: 4 }, 400);
        }
        profile.email_verified_at = new Date().toISOString();
        return json(route, { ok: true, email: profile.email });
      case 'request_password_reset':
        return json(route, { ok: true });
      case 'reset_password': {
        if (body.code !== '654321') {
          return json(route, { error: 'code_invalid', code: 'code_invalid', attemptsLeft: 4 }, 400);
        }
        const user = Array.from(state.users.values())[0];
        if (user) user.password = body.newPassword ?? '';
        return json(route, { ok: true, username: user?.username });
      }
      default:
        return json(route, { ok: true, sent: false });
    }
  });
}

test.describe('SaaS account: email verification, profile and devices', () => {
  test('owner verifies email with a code, edits profile and signs out other devices', async ({
    page,
    context,
  }) => {
    const state: MockServerState = { users: new Map() };
    await context.addInitScript((id) => localStorage.setItem('tillivo_device_id', id), THIS_DEVICE);
    await attachSupabaseMocks(context, state);
    await attachAccountMocks(context, state);

    await page.goto('/signup');
    await page.getByLabel('Shop name').fill('Bazaar Shoes');
    await page.getByLabel('Your name').fill('Test Owner');
    await page.getByLabel('Email', { exact: true }).fill('Owner@Example.com');
    await page.getByLabel('Username').fill('ramesh1');
    await page.locator('#signup-password').fill('secret1234');
    await page.getByRole('button', { name: 'Create my shop' }).click();

    // Step 2: verify the email typed at sign-up
    await expect(page.getByRole('heading', { name: 'Verify your email' })).toBeVisible();
    await expect(page.locator('#verify-email')).toHaveValue('owner@example.com');
    await page.getByRole('button', { name: 'Send code' }).click();
    await expect(page.getByText('We sent a 6-digit code to owner@example.com.')).toBeVisible();
    await expect(page.getByText(/Resend code in \d+s/)).toBeVisible();

    const codeInput = page.getByLabel('6-digit code from your email');
    await codeInput.fill('111111');
    await expect(page.getByText("That code isn't right.")).toBeVisible();
    await expect(page.getByText('4 tries left.')).toBeVisible();
    await codeInput.fill('123456');

    await expect(page.getByRole('heading', { name: 'What kind of shop is this?' })).toBeVisible();
    await page.getByRole('button', { name: 'Shoe store' }).click();

    // Profile
    await page.goto('/account');
    await expect(page.getByRole('heading', { name: 'Test Owner' })).toBeVisible();
    await expect(page.getByText('owner@example.com')).toBeVisible();
    await expect(page.getByText('Verified', { exact: true })).toBeVisible();
    await page.getByLabel('Full name').fill('Ramesh Kumar');
    await page.getByLabel('Mobile number').fill('+91 98765 43210');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Profile saved')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Ramesh Kumar' })).toBeVisible();

    // Devices
    await page.getByRole('link', { name: 'Devices' }).click();
    await expect(page.getByText('This device')).toBeVisible();
    await expect(page.getByText('Edge on Windows')).toBeVisible();
    await page.getByRole('button', { name: 'Sign out all other devices' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Sign out all other devices' })
      .click();
    await expect(page.getByText('Signed out of 1 device')).toBeVisible();
    await expect(page.getByText('Edge on Windows')).toHaveCount(0);
  });

  test('owner resets a forgotten password with an emailed code', async ({ page, context }) => {
    const state: MockServerState = { users: new Map() };
    state.users.set('ramesh1@shop.local', {
      id: '11111111-1111-4111-8111-111111111101',
      email: 'ramesh1@shop.local',
      password: 'old-secret1',
      orgId: '22222222-2222-4222-8222-222222222201',
      orgName: 'Bazaar Shoes',
      businessId: '33333333-3333-4333-8333-333333333301',
      shopCode: 'BAZ41',
      ownerName: 'Ramesh',
      username: 'ramesh1',
      language: 'en',
    });
    await attachSupabaseMocks(context, state);
    await attachAccountMocks(context, state);

    await page.goto('/login');
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
    await page.getByLabel('Username or email').fill('owner@example.com');
    await page.getByRole('button', { name: 'Send reset code' }).click();
    await expect(page.getByText(/we've sent a code/)).toBeVisible();

    // Wrong code is rejected
    await page.getByLabel('6-digit code').fill('000000');
    await page.getByLabel('New password').fill('Bazaar-Shoes-2026');
    await page.getByRole('button', { name: 'Reset password' }).click();
    await expect(page.getByText("That code isn't right.")).toBeVisible();

    // Right code resets and returns to sign in with the username filled in
    await page.getByLabel('6-digit code').fill('654321');
    await page.getByRole('button', { name: 'Reset password' }).click();
    await expect(page.getByText('Password updated. Sign in with your new password.')).toBeVisible();
    await expect(page.locator('#owner-username')).toHaveValue('ramesh1');
    await page.locator('#owner-password').fill('Bazaar-Shoes-2026');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('button', { name: 'Scan barcode' })).toBeVisible();
  });
});
