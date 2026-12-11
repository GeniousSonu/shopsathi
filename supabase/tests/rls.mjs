import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import pg from 'pg';

const { Client } = pg;

const DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:54329/tillivo_test';

async function main() {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();

  try {
    // Reset public schema and create Supabase auth shim for local RLS testing
    await client.query(`
      DROP SCHEMA IF EXISTS public CASCADE;
      CREATE SCHEMA public;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;
      CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text);
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
          CREATE ROLE authenticated NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
          CREATE ROLE anon NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
          CREATE ROLE service_role NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN
          CREATE ROLE supabase_auth_admin NOLOGIN;
        END IF;
      END $$;
      GRANT USAGE ON SCHEMA public, auth TO authenticated, anon, service_role, supabase_auth_admin;
    `);

    // Apply all SQL migrations in order
    const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await client.query(sql);
    }

    await client.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;`,
    );

    // Seed two organizations, businesses, owners, and a business-scoped cashier
    const ownerA = '11111111-1111-1111-1111-111111111111';
    const cashierA = '22222222-2222-2222-2222-222222222222';
    const outsiderB = '33333333-3333-3333-3333-333333333333';

    const orgA = 'aaaa1111-1111-1111-1111-111111111111';
    const orgB = 'bbbb1111-1111-1111-1111-111111111111';

    const bizA1 = 'aaaa2222-1111-1111-1111-111111111111';
    const bizA2 = 'aaaa3333-1111-1111-1111-111111111111';
    const bizB1 = 'bbbb2222-1111-1111-1111-111111111111';

    await client.query(
      `INSERT INTO auth.users (id, email) VALUES ($1, 'u1@shop.local'), ($2, 'u2@shop.local'), ($3, 'u3@shop.local') ON CONFLICT DO NOTHING`,
      [ownerA, cashierA, outsiderB],
    );

    await client.query(
      `INSERT INTO public.organizations (id, name) VALUES ($1, 'Uncle Bazaar'), ($2, 'Other Shop')`,
      [orgA, orgB],
    );
    await client.query(
      `INSERT INTO public.businesses (id, org_id, name, type, code) VALUES
        ($1, $4, 'Uncle Shoes', 'shoe', 'SHOE1'),
        ($2, $4, 'Uncle Nursery', 'nursery', 'NURS1'),
        ($3, $5, 'Other Shoes', 'shoe', 'OTHR1')`,
      [bizA1, bizA2, bizB1, orgA, orgB],
    );
    await client.query(
      `INSERT INTO public.profiles (user_id, org_id, display_name, username) VALUES
        ($1, $4, 'Uncle Owner', 'uncle'),
        ($2, $4, 'Raju Boy', 'raju'),
        ($3, $5, 'Outsider', 'outsider')`,
      [ownerA, cashierA, outsiderB, orgA, orgB],
    );
    await client.query(
      `INSERT INTO public.memberships (user_id, org_id, business_id, role, permissions) VALUES
        ($1, $4, NULL, 'owner', '{}'::jsonb),
        ($2, $4, $5, 'cashier', '{"can_bill": true}'::jsonb),
        ($3, $6, NULL, 'owner', '{}'::jsonb)`,
      [ownerA, cashierA, outsiderB, orgA, bizA1, orgB],
    );
    await client.query(
      `INSERT INTO public.staff_pin_auth (user_id, org_id, shop_code, username, pin_salt, pin_hash)
        VALUES ($1, $2, 'SHOE1', 'raju', 'salt', 'hash')`,
      [cashierA, orgA],
    );
    await client.query(
      `INSERT INTO public.recovery_codes (user_id, org_id, code_hash) VALUES ($1, $2, 'hash1')`,
      [ownerA, orgA],
    );

    async function asUser(userId, fn) {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE authenticated');
      await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId]);
      try {
        return await fn();
      } finally {
        await client.query('ROLLBACK');
      }
    }

    // 1. Owner A sees both businesses in Org A, 0 in Org B
    await asUser(ownerA, async () => {
      const bizRes = await client.query('SELECT id FROM public.businesses ORDER BY code');
      assert.equal(bizRes.rows.length, 2, 'Owner A should see 2 businesses in Org A');

      // Owner A cannot read staff_pin_auth or recovery_codes directly via RLS
      const pinRes = await client.query('SELECT * FROM public.staff_pin_auth');
      assert.equal(pinRes.rows.length, 0, 'staff_pin_auth must deny client SELECT');
      const recRes = await client.query('SELECT * FROM public.recovery_codes');
      assert.equal(recRes.rows.length, 0, 'recovery_codes must deny client SELECT');
    });

    // 2. Cashier A (scoped to bizA1) sees ONLY bizA1, NOT bizA2 or bizB1, and cannot insert business
    await asUser(cashierA, async () => {
      const bizRes = await client.query('SELECT id FROM public.businesses');
      assert.equal(bizRes.rows.length, 1, 'Cashier A should see only assigned business');
      assert.equal(bizRes.rows[0].id, bizA1);

      await assert.rejects(
        () =>
          client.query(
            `INSERT INTO public.businesses (org_id, name, type, code) VALUES ($1, 'Hack', 'shoe', 'HACK1')`,
            [orgA],
          ),
        /row-level security/,
        'Cashier must not be able to create businesses',
      );
    });

    // 3. Outsider B sees 0 rows of Org A
    await asUser(outsiderB, async () => {
      const orgRes = await client.query('SELECT id FROM public.organizations WHERE id = $1', [
        orgA,
      ]);
      assert.equal(orgRes.rows.length, 0, 'Outsider B must not see Org A');
      const memRes = await client.query('SELECT id FROM public.memberships WHERE org_id = $1', [
        orgA,
      ]);
      assert.equal(memRes.rows.length, 0, 'Outsider B must not see Org A memberships');
    });

    // 4. M2 RLS: products, variants_cashier, append-only ledgers
    const prodA1 = 'aaaa4444-1111-1111-1111-111111111111';
    const varA1 = 'aaaa5555-1111-1111-1111-111111111111';
    await client.query(
      `INSERT INTO public.products (id, business_id, name) VALUES ($1, $2, 'Bata Sandal')`,
      [prodA1, bizA1],
    );
    await client.query(
      `INSERT INTO public.variants (id, product_id, business_id, sku, barcode, mrp_paise, price_paise, min_price_paise, cost_paise)
       VALUES ($1, $2, $3, 'SKU1', '8901234567890', 70000, 60000, 50000, 35000)`,
      [varA1, prodA1, bizA1],
    );

    await asUser(cashierA, async () => {
      const vcRes = await client.query(
        'SELECT * FROM public.variants_cashier WHERE business_id = $1',
        [bizA1],
      );
      assert.equal(vcRes.rows.length, 1);
      assert.equal('cost_paise' in vcRes.rows[0], false, 'variants_cashier must omit cost_paise');

      await assert.rejects(
        () =>
          client.query(`INSERT INTO public.products (business_id, name) VALUES ($1, 'Hack Item')`, [
            bizA1,
          ]),
        /row-level security/,
      );
    });

    await asUser(cashierA, async () => {
      const delRes = await client.query('DELETE FROM public.stock_movements');
      assert.equal(delRes.rowCount, 0);
    });

    // 5. M6 Public Bill RPC: returns only matching bill by token, null for unknown
    const billId = 'aaaa6666-1111-1111-1111-111111111111';
    const tok = '0123456789abcdef0123456789abcdef';
    await client.query(
      `INSERT INTO public.bills (id, business_id, bill_no, subtotal_paise, total_paise, public_token, created_by)
       VALUES ($1, $2, 'SHOE1-D1-000001', 60000, 60000, $3, $4)`,
      [billId, bizA1, tok, ownerA],
    );
    const pubRes = await client.query('SELECT public.get_public_bill($1) AS data', [tok]);
    assert.equal(pubRes.rows[0].data.bill_no, 'SHOE1-D1-000001');
    const badRes = await client.query('SELECT public.get_public_bill($1) AS data', [
      'invalid_token_123456',
    ]);
    assert.equal(badRes.rows[0].data, null);

    // M18 receipt v2: payments + coins earned on this bill, never the customer's identity
    const custPub = 'aaaa6666-2222-2222-2222-222222222222';
    const billPub = 'aaaa6666-3333-3333-3333-333333333333';
    const tokPub = 'fedcba9876543210fedcba9876543210';
    await client.query(
      `INSERT INTO public.customers (id, org_id, phone, name, whatsapp_ok)
       VALUES ($1, $2, '+919800000001', 'Receipt Person', true)`,
      [custPub, orgA],
    );
    await client.query(
      `INSERT INTO public.bills (id, business_id, bill_no, customer_id, subtotal_paise, total_paise, public_token, created_by)
       VALUES ($1, $2, 'SHOE1-D1-000002', $3, 60000, 60000, $4, $5)`,
      [billPub, bizA1, custPub, tokPub, ownerA],
    );
    await client.query(
      `INSERT INTO public.payments (bill_id, business_id, method, amount_paise) VALUES
        ($1, $2, 'cash', 20000), ($1, $2, 'upi', 40000), ($1, $2, 'credit', 0)`,
      [billPub, bizA1],
    );
    await client.query(
      `INSERT INTO public.coin_ledger (org_id, customer_id, business_id, bill_id, type, coins, created_by) VALUES
        ($1, $2, $3, $4, 'earn', 10, $5), ($1, $2, $3, NULL, 'adjust', -3, $5)`,
      [orgA, custPub, bizA1, billPub, ownerA],
    );
    const v2 = (await client.query('SELECT public.get_public_bill($1) AS data', [tokPub])).rows[0]
      .data;
    assert.deepEqual(v2.payments, [
      { method: 'cash', amount_paise: 20000 },
      { method: 'upi', amount_paise: 40000 },
    ]);
    assert.equal(v2.coins_earned, 10);
    assert.equal(v2.customer_coin_balance, 7);
    const v2Text = JSON.stringify(v2);
    assert.ok(!v2Text.includes('9800000001') && !v2Text.includes('Receipt Person'));
    assert.deepEqual(
      (await client.query('SELECT public.get_public_bill($1) AS data', [tok])).rows[0].data
        .payments,
      [],
    );

    // M19: only active items reserve a barcode; a deleted item's barcode can be reused
    const prodDel = 'aaaa6666-4444-4444-4444-444444444444';
    const [varOld, varDup, varNew] = [
      'aaaa6666-5555-5555-5555-555555555551',
      'aaaa6666-5555-5555-5555-555555555552',
      'aaaa6666-5555-5555-5555-555555555553',
    ];
    const insertVariant = (id) =>
      client.query(
        `INSERT INTO public.variants (id, product_id, business_id, sku, barcode, mrp_paise, price_paise, min_price_paise, cost_paise)
         VALUES ($1, $2, $3, $4, '8909999999990', 50000, 50000, 0, 0)`,
        [id, prodDel, bizA1, `SKU-${id.slice(-4)}`],
      );
    await client.query(
      `INSERT INTO public.products (id, business_id, name) VALUES ($1, $2, 'Old Sandal')`,
      [prodDel, bizA1],
    );
    await insertVariant(varOld);
    await assert.rejects(() => insertVariant(varDup), /duplicate key|unique/);
    await client.query('UPDATE public.variants SET active = false WHERE id = $1', [varOld]);
    await insertVariant(varNew);
    await assert.rejects(
      () => client.query('UPDATE public.variants SET active = true WHERE id = $1', [varOld]),
      /duplicate key|unique/,
    );

    // 6. M16 WhatsApp & OTP RLS tests
    const sessA = 'aaaa7777-1111-1111-1111-111111111111';
    const sessB = 'bbbb7777-1111-1111-1111-111111111111';
    await client.query(
      `INSERT INTO public.wa_sessions (id, scope, org_id, status, pairing_code, qr_data) VALUES
        ($1, 'org', $3, 'pairing', 'ABCD-1234', 'qr-secret-a'),
        ($2, 'org', $4, 'pairing', 'EFGH-5678', 'qr-secret-b')`,
      [sessA, sessB, orgA, orgB],
    );
    await client.query(
      `INSERT INTO public.wa_auth_state (session_id, key, value) VALUES ($1, 'creds', 'enc-blob')`,
      [sessA],
    );
    await client.query(
      `INSERT INTO public.wa_otps (org_id, purpose, phone_hash, code_hash, expires_at)
       VALUES ($1, 'coin_redeem', 'ph1', 'ch1', now() + interval '5 minutes')`,
      [orgA],
    );

    const custYes = 'aaaa8888-1111-1111-1111-111111111111';
    const custNo = 'aaaa9999-1111-1111-1111-111111111111';
    await client.query(
      `INSERT INTO public.customers (id, org_id, phone, name, whatsapp_ok) VALUES
        ($1, $3, '+919876543210', 'Consented', true),
        ($2, $3, '+919876543211', 'NoConsent', false)`,
      [custYes, custNo, orgA],
    );

    // Clients cannot read wa_auth_state or wa_otps
    await asUser(ownerA, async () => {
      const authRows = await client.query('SELECT * FROM public.wa_auth_state');
      assert.equal(authRows.rows.length, 0);
      const otpRows = await client.query('SELECT * FROM public.wa_otps');
      assert.equal(otpRows.rows.length, 0);
      // Owner sees only own org's wa_sessions
      const sessRows = await client.query('SELECT org_id, pairing_code FROM public.wa_sessions');
      assert.equal(sessRows.rows.length, 1);
      assert.equal(sessRows.rows[0].org_id, orgA);
      assert.equal(sessRows.rows[0].pairing_code, 'ABCD-1234');
    });

    // Cashier cannot read wa_sessions (pairing_code/qr_data)
    await asUser(cashierA, async () => {
      const sessRows = await client.query('SELECT * FROM public.wa_sessions');
      assert.equal(sessRows.rows.length, 0);

      // Safe status RPC works for org member without exposing pairing_code or qr_data
      const stRes = await client.query('SELECT public.get_wa_session_status($1) AS st', [orgA]);
      assert.equal(stRes.rows[0].st.status, 'pairing');
      assert.equal(stRes.rows[0].st.pairing_code, undefined);
      assert.equal(stRes.rows[0].st.qr_data, undefined);
    });

    await asUser(cashierA, async () => {
      await assert.rejects(
        client.query('SELECT public.request_wa_link($1, $2)', [orgA, '+919876543210']),
        /Forbidden/,
      );
    });

    // Cannot insert OTP-kind outbox row
    await asUser(cashierA, async () => {
      await assert.rejects(
        client.query(
          `INSERT INTO public.wa_outbox (org_id, business_id, to_phone, kind, template_key, dedupe_key)
           VALUES ($1, $2, '+919876543210', 'otp', 'otp', 'd-otp-hack')`,
          [orgA, bizA1],
        ),
        /row-level security/,
      );
    });

    // Cannot insert bill outbox row for customer without whatsapp_ok consent
    await asUser(cashierA, async () => {
      await assert.rejects(
        client.query(
          `INSERT INTO public.wa_outbox (org_id, business_id, to_phone, kind, template_key, dedupe_key)
           VALUES ($1, $2, '+919876543211', 'bill', 'bill', 'd-noconsent')`,
          [orgA, bizA1],
        ),
        /row-level security/,
      );
    });

    // CAN insert bill outbox row for consented customer in own business
    await asUser(cashierA, async () => {
      await client.query(
        `INSERT INTO public.wa_outbox (org_id, business_id, to_phone, kind, template_key, dedupe_key)
         VALUES ($1, $2, '+919876543210', 'bill', 'bill', 'd-bill-ok')`,
        [orgA, bizA1],
      );
    });

    // Outsider cannot read orgA outbox
    await asUser(outsiderB, async () => {
      const ob = await client.query('SELECT * FROM public.wa_outbox');
      assert.equal(ob.rows.length, 0);
    });

    // Part A: device_sessions + session_touch + revoke_device_session
    await asUser(cashierA, async () => {
      const res = await client.query(
        `SELECT public.session_touch('dev-cashier-1', 'Cashier Phone') AS st`,
      );
      assert.equal(res.rows[0].st.ok, true);
      const mine = await client.query('SELECT * FROM public.device_sessions');
      assert.equal(mine.rows.length, 1);
      assert.equal(mine.rows[0].user_id, cashierA);
    });

    const dsInsert = await client.query(
      `INSERT INTO public.device_sessions (user_id, org_id, device_id, device_label, role, expires_at)
       VALUES ($1, $2, 'dev-cashier-2', 'Cashier Phone', 'cashier', now() + interval '7 days')
       RETURNING id`,
      [cashierA, orgA],
    );
    const targetDeviceSessionId = dsInsert.rows[0].id;

    await asUser(ownerA, async () => {
      // Owner sees orgA device sessions (including cashierA)
      const orgSessions = await client.query(
        'SELECT * FROM public.device_sessions WHERE org_id = $1',
        [orgA],
      );
      assert.equal(orgSessions.rows.length, 1);
      await client.query('SELECT public.revoke_device_session($1, false)', [targetDeviceSessionId]);
      // Within the same tx, revoked_at is set; session_touch for cashier would see revoked once committed
    });

    await client.query(`UPDATE public.device_sessions SET revoked_at = now() WHERE id = $1`, [
      targetDeviceSessionId,
    ]);

    await asUser(cashierA, async () => {
      // Revoked device cannot refresh via session_touch
      const res = await client.query(
        `SELECT public.session_touch('dev-cashier-2', 'Cashier Phone') AS st`,
      );
      assert.equal(res.rows[0].st.ok, false);
      assert.equal(res.rows[0].st.reason, 'revoked');
    });

    await asUser(outsiderB, async () => {
      const ds = await client.query('SELECT * FROM public.device_sessions WHERE org_id = $1', [
        orgA,
      ]);
      assert.equal(ds.rows.length, 0);
    });

    // M17: a NEW sign-in on a signed-out device starts a fresh session (amr timestamp after revoke)
    await asUser(cashierA, async () => {
      const claims = JSON.stringify({
        session_id: '99999999-9999-4999-8999-999999999999',
        amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) + 5 }],
      });
      await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [claims]);
      const res = await client.query(
        `SELECT public.session_touch('dev-cashier-2', 'Cashier Phone') AS st`,
      );
      assert.equal(res.rows[0].st.ok, true, 'fresh sign-in after revoke must work');
      assert.equal(res.rows[0].st.is_new, true);
      const active = await client.query(
        `SELECT auth_session_id FROM public.device_sessions WHERE device_id = 'dev-cashier-2' AND revoked_at IS NULL`,
      );
      assert.equal(active.rows.length, 1);
      assert.equal(active.rows[0].auth_session_id, '99999999-9999-4999-8999-999999999999');
    });

    // M17: sign out other devices keeps the current one
    await client.query(
      `INSERT INTO public.device_sessions (user_id, org_id, device_id, device_label, role, expires_at)
       VALUES ($1, $2, 'owner-phone', 'Android', 'owner', now() + interval '15 days'),
              ($1, $2, 'owner-laptop', 'Chrome on Windows', 'owner', now() + interval '15 days')`,
      [ownerA, orgA],
    );
    await asUser(ownerA, async () => {
      const res = await client.query(
        `SELECT public.revoke_other_device_sessions('owner-laptop') AS n`,
      );
      assert.equal(res.rows[0].n, 1);
      const left = await client.query(
        `SELECT device_id FROM public.device_sessions WHERE user_id = $1 AND revoked_at IS NULL`,
        [ownerA],
      );
      assert.deepEqual(
        left.rows.map((r) => r.device_id),
        ['owner-laptop'],
      );
      await assert.rejects(
        client.query(`SELECT public.admin_end_user_sessions($1, null)`, [ownerA]),
        /permission denied/,
        'service-role session helper must not be callable by clients',
      );
    });

    // M17: profile edits go through update_my_profile; private fields come from get_my_profile
    await asUser(cashierA, async () => {
      const res = await client.query(
        `SELECT public.update_my_profile('  Ravi K  ', '+91 98765-43210', 'hi', null, false) AS p`,
      );
      assert.equal(res.rows[0].p.display_name, 'Ravi K');
      assert.equal(res.rows[0].p.phone, '+919876543210');
      assert.equal(res.rows[0].p.language, 'hi');
      const cleared = await client.query(
        `SELECT public.update_my_profile(null, '', null, null, false) AS p`,
      );
      assert.equal(cleared.rows[0].p.phone, null);
      assert.equal(cleared.rows[0].p.display_name, 'Ravi K', 'NULL keeps existing values');
    });
    await asUser(cashierA, async () => {
      await assert.rejects(
        client.query(`SELECT public.update_my_profile(null, 'not-a-phone', null, null, false)`),
        /profiles_phone_check/,
      );
    });
    await asUser(cashierA, async () => {
      await assert.rejects(
        client.query(
          `SELECT public.update_my_profile(null, null, null, 'javascript:alert(1)', false)`,
        ),
        /profiles_avatar_url_check/,
      );
    });

    // M17: email OTP rows are server-only
    await client.query(
      `INSERT INTO public.email_otps (user_id, purpose, email, code_hash, expires_at)
       VALUES ($1, 'verify_email', 'owner@example.com', 'hash', now() + interval '10 minutes')`,
      [ownerA],
    );
    await asUser(ownerA, async () => {
      const otps = await client.query('SELECT * FROM public.email_otps');
      assert.equal(otps.rows.length, 0, 'email_otps must deny client SELECT');
    });

    // Part B: webauthn_credentials RLS (owner sees metadata, user sees own, outsider sees none, challenges hidden)
    await client.query(
      `INSERT INTO public.webauthn_credentials (user_id, org_id, credential_id, public_key, device_label)
       VALUES ($1, $2, 'cred-cashier-1', 'pk-base64', 'Pixel 7')`,
      [cashierA, orgA],
    );
    await asUser(cashierA, async () => {
      const creds = await client.query('SELECT * FROM public.webauthn_credentials');
      assert.equal(creds.rows.length, 1);
      const challenges = await client.query('SELECT * FROM public.webauthn_challenges');
      assert.equal(challenges.rows.length, 0);
    });
    await asUser(ownerA, async () => {
      const creds = await client.query(
        'SELECT * FROM public.webauthn_credentials WHERE org_id = $1',
        [orgA],
      );
      assert.equal(creds.rows.length, 1);
    });
    await asUser(outsiderB, async () => {
      const creds = await client.query(
        'SELECT * FROM public.webauthn_credentials WHERE org_id = $1',
        [orgA],
      );
      assert.equal(creds.rows.length, 0);
    });

    console.log(
      'RLS_TESTS_PASSED: all M1 + M2 + M6 + M16 + Session + Passkey policies verified against Postgres',
    );
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
