import type { BrowserContext, Route } from '@playwright/test';

export interface MockServerState {
  users: Map<
    string,
    {
      id: string;
      email: string;
      password: string;
      orgId: string;
      orgName: string;
      businessId: string;
      shopCode: string;
      ownerName: string;
      username: string;
      language: string;
    }
  >;
  forceServerError?: boolean;
  activeEmail?: string;
  platformConfig?: { data_epoch: number; reset_local: boolean };
  subscription?: { plan: string; status: string; ends_at: string | null };
}

export async function attachSupabaseMocks(context: BrowserContext, state: MockServerState) {
  // Supabase realtime opens a WebSocket for cross-device sync. Handle it locally so the
  // suite never dials out: an unreachable socket logs console errors and makes tests that
  // assert a clean console depend on the machine's network.
  await context.routeWebSocket(/\/realtime\/v1\/websocket/, () => {
    // Accept the connection and never forward it to a real server.
  });

  // Catch-all fallbacks registered FIRST so the specific routes below take precedence
  // (Playwright gives later-registered routes priority). These guarantee the E2E suite never
  // reaches the real network: an un-mocked Supabase call must fail fast and locally, otherwise
  // the request hangs and components that wait on it never leave their loading state.
  await context.route('**/rest/v1/**', async (route: Route) => {
    // PostgREST returns a JSON value for /rpc/ calls and a row array for table reads.
    const isRpc = new URL(route.request().url()).pathname.includes('/rest/v1/rpc/');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: isRpc ? 'null' : '[]',
    });
  });
  await context.route('**/functions/v1/**', async (route: Route) => {
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'not mocked' }),
    });
  });
  await context.route('**/auth/v1/**', async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await context.route('**/functions/v1/owner-signup', async (route: Route) => {
    if (state.forceServerError) {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Internal server error' }),
      });
      return;
    }
    const body = route.request().postDataJSON() as {
      shopName: string;
      ownerName?: string;
      username: string;
      password: string;
      language?: string;
    };
    const username = body.username.trim().toLowerCase();
    const email = `${username}@shop.local`;
    if (state.users.has(email)) {
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Username is already taken', code: 'username_taken' }),
      });
      return;
    }
    const idx = state.users.size + 1;
    const id = `11111111-1111-4111-8111-11111111110${idx}`;
    const orgId = `22222222-2222-4222-8222-22222222220${idx}`;
    const businessId = `33333333-3333-4333-8333-33333333330${idx}`;
    const shopCode = `BAZ4${idx}`;
    state.activeEmail = email;
    state.users.set(email, {
      id,
      email,
      password: body.password,
      orgId,
      orgName: body.shopName,
      businessId,
      shopCode,
      ownerName: body.ownerName ?? body.shopName,
      username,
      language: body.language ?? 'en',
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        userId: id,
        orgId,
        businessId,
        shopCode,
        recoveryCodes: ['AAAAA-11111', 'BBBBB-22222'],
      }),
    });
  });

  await context.route('**/auth/v1/token*', async (route: Route) => {
    if (state.forceServerError) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Service unavailable' }),
      });
      return;
    }
    const body = route.request().postDataJSON() as { email?: string; password?: string };
    const user = body.email ? state.users.get(body.email) : undefined;
    if (!user || user.password !== body.password) {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'invalid_grant',
          error_description: 'Invalid login credentials',
        }),
      });
      return;
    }
    state.activeEmail = user.email;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: 'mock-access-token',
        token_type: 'bearer',
        expires_in: 3600,
        refresh_token: 'mock-refresh-token',
        user: { id: user.id, email: user.email, aud: 'authenticated', role: 'authenticated' },
      }),
    });
  });

  await context.route('**/auth/v1/logout*', async (route: Route) => {
    await route.fulfill({ status: 204, body: '' });
  });

  const getActive = () =>
    (state.activeEmail ? state.users.get(state.activeEmail) : undefined) ??
    Array.from(state.users.values())[0];

  await context.route('**/rest/v1/profiles*', async (route: Route) => {
    const first = getActive();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        first
          ? {
              user_id: first.id,
              org_id: first.orgId,
              display_name: first.ownerName,
              username: first.username,
              language: first.language,
            }
          : null,
      ),
    });
  });

  await context.route('**/rest/v1/organizations*', async (route: Route) => {
    const first = getActive();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        first
          ? {
              id: first.orgId,
              name: first.orgName,
              coin_rules: {
                coinName: 'Coins',
                earnAmountPaise: 60000,
                earnCoins: 10,
                coinValuePaise: 100,
                maxRedeemCoins: 50,
                expiryMonths: null,
              },
              is_demo: false,
              demo_expires_at: null,
            }
          : null,
      ),
    });
  });

  await context.route('**/rest/v1/businesses*', async (route: Route) => {
    const first = getActive();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        first
          ? [
              {
                id: first.businessId,
                org_id: first.orgId,
                name: first.orgName,
                type: 'shoe',
                code: first.shopCode,
                address: '',
                phone: '',
                gstin: null,
                upi_id: null,
                receipt_footer: '',
                printer_paper: 58,
                allow_negative_stock: true,
                round_off_enabled: true,
                require_pin_for_redeem: false,
                coin_override: null,
              },
            ]
          : [],
      ),
    });
  });

  await context.route('**/rest/v1/memberships*', async (route: Route) => {
    const first = getActive();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        first
          ? {
              org_id: first.orgId,
              business_id: null,
              role: 'owner',
              permissions: {},
              max_discount_percent: 100,
              active: true,
            }
          : null,
      ),
    });
  });

  await context.route('**/rest/v1/platform_config*', async (route: Route) => {
    const cfg = state.platformConfig ?? { data_epoch: 1, reset_local: false };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(cfg),
    });
  });

  await context.route('**/rest/v1/subscriptions*', async (route: Route) => {
    const first = getActive();
    const sub = state.subscription ?? {
      plan: 'trial',
      status: 'trial',
      ends_at: new Date(Date.now() + 30 * 86400_000).toISOString(),
    };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        first
          ? {
              org_id: first.orgId,
              plan: sub.plan,
              status: sub.status,
              starts_at: new Date().toISOString(),
              ends_at: sub.ends_at,
              source: 'manual',
            }
          : null,
      ),
    });
  });

  await context.route('**/rest/v1/rpc/sync_push', async (route: Route) => {
    const body =
      (route.request().postDataJSON() as { batch?: Array<{ id: string; table: string }> }) ?? {};
    const results = (body.batch ?? []).map((item) => ({
      id: item.id,
      table: item.table,
      status: 'ok',
    }));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ schema_version: 1, min_supported_version: 1, results }),
    });
  });

  await context.route('**/rest/v1/rpc/sync_pull', async (route: Route) => {
    const cfg = state.platformConfig ?? { data_epoch: 1, reset_local: false };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data_epoch: cfg.data_epoch,
        reset_local: cfg.reset_local,
        schema_version: 1,
        min_supported_version: 1,
        changes: {},
      }),
    });
  });

  await context.route('**/functions/v1/image_upload_url', async (route: Route) => {
    const body = route.request().postDataJSON() as { image_id: string; business_id: string };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        path: `org/${body.business_id}/products/${body.image_id}.webp`,
        thumbPath: `org/${body.business_id}/products/${body.image_id}_t.webp`,
        mainUploadUrl: `https://mock-storage.local/upload/${body.image_id}.webp`,
        thumbUploadUrl: `https://mock-storage.local/upload/${body.image_id}_t.webp`,
        quotaBytes: 100 * 1024 * 1024,
        usedBytes: 10240,
      }),
    });
  });

  await context.route('https://mock-storage.local/**', async (route: Route) => {
    await route.fulfill({ status: 200, body: '' });
  });

  await context.route('**/functions/v1/staff-create', async (route: Route) => {
    const body = route.request().postDataJSON() as {
      username: string;
      displayName: string;
      role: string;
    };
    const staffId = `00000000-0000-4000-8000-${String(state.users.size + 101).padStart(12, '0')}`;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        userId: staffId,
        username: body.username,
        displayName: body.displayName,
        role: body.role,
      }),
    });
  });

  await context.route('**/functions/v1/staff-login', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });

  await context.route('**/functions/v1/image_confirm', async (route: Route) => {
    const body = route.request().postDataJSON() as { image_id: string };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ready',
        id: body.image_id,
        bytes: 8192,
        orgUsedBytes: 18432,
      }),
    });
  });
}

export async function signupOwner(
  page: import('@playwright/test').Page,
  context: BrowserContext,
  opts: {
    shopName: string;
    username: string;
    password?: string;
    businessType?: string;
  },
): Promise<MockServerState> {
  const state: MockServerState = { users: new Map() };
  await attachSupabaseMocks(context, state);
  await page.goto('/signup');
  await page.getByLabel('Shop name').fill(opts.shopName);
  await page.getByLabel('Your name').fill('Test Owner');
  await page.getByLabel('Email', { exact: true }).fill('owner@example.com');
  await page.getByLabel('Username').fill(opts.username);
  await page.locator('#signup-password').fill(opts.password ?? 'secret1234');
  await page.locator('button[type="submit"]').click();
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await page.getByRole('button', { name: opts.businessType ?? 'Shoe store' }).click();
  return state;
}
