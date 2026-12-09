import { expect, test } from '@playwright/test';

const TEST_ORIGIN = 'http://localhost:4173';

test.describe('Step 0 Reproductions', () => {
  test('reproduces completed user being sent back to /onboarding when visiting /signup', async ({
    page,
  }) => {
    const userId = '99999999-1111-1111-1111-111111111111';
    const orgId = '99999999-2222-2222-2222-222222222222';
    const bizId = '99999999-3333-3333-3333-333333333333';

    await page.route('**/auth/v1/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/token')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            access_token: 'mock-access',
            token_type: 'bearer',
            expires_in: 3600,
            refresh_token: 'mock-refresh',
            user: { id: userId, email: 'repro@shop.local' },
          }),
        });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });

    await page.route('**/rest/v1/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/profiles')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            user_id: userId,
            org_id: orgId,
            display_name: 'Repro Owner',
            username: 'reproowner',
            language: 'en',
          }),
        });
      }
      if (url.includes('/organizations')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: orgId,
            name: 'Repro Shop',
            coin_rules: null,
            onboarding_state: 'completed',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }),
        });
      }
      if (url.includes('/memberships')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            role: 'owner',
            permissions: {},
            max_discount_percent: 100,
            active: true,
            business_id: null,
          }),
        });
      }
      if (url.includes('/businesses')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              id: bizId,
              org_id: orgId,
              name: 'Repro Shop',
              type: 'shoe',
              code: 'REP1',
              address: '',
              phone: '',
              gstin: null,
              upi_id: null,
              receipt_footer: '',
              printer_paper: 58,
              allow_negative_stock: true,
              round_off_enabled: true,
              require_pin_for_redeem: false,
              redeem_verification: 'off',
              verify_customer_phone: false,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ]),
        });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.goto(`${TEST_ORIGIN}/login`);
    await page.getByLabel('Username').fill('reproowner');
    await page.getByLabel('Password', { exact: true }).fill('secret123');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/bill/);

    // Completed user navigating to /signup must land on /bill, never /onboarding
    await page.goto(`${TEST_ORIGIN}/signup`);
    await expect(page).toHaveURL(/\/bill/);
  });
});

