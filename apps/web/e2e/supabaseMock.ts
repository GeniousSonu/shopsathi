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
}

export async function attachSupabaseMocks(context: BrowserContext, state: MockServerState) {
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
    const id = '11111111-1111-4111-8111-111111111111';
    const orgId = '22222222-2222-4222-8222-222222222222';
    const businessId = '33333333-3333-4333-8333-333333333333';
    const shopCode = 'BAZ42';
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

  await context.route('**/rest/v1/profiles*', async (route: Route) => {
    const first = Array.from(state.users.values())[0];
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
    const first = Array.from(state.users.values())[0];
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
    const first = Array.from(state.users.values())[0];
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
    const first = Array.from(state.users.values())[0];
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
}

