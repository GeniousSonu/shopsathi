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
    await client.query(`
      DROP SCHEMA IF EXISTS public CASCADE;
      CREATE SCHEMA public;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;
      CREATE TABLE IF NOT EXISTS auth.users (
        id uuid PRIMARY KEY,
        email text
      );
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
      END $$;
      GRANT USAGE ON SCHEMA public, auth TO authenticated, anon, service_role;
    `);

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

    const ownerId = '11111111-1111-4111-8111-111111111111';
    const managerId = '22222222-2222-4222-8222-222222222222';
    const cashierId = '33333333-3333-4333-8333-333333333333';
    const outsiderId = '44444444-4444-4444-8444-444444444444';

    const orgA = 'aaaa1111-1111-4111-8111-111111111111';
    const orgB = 'bbbb1111-1111-4111-8111-111111111111';
    const bizA1 = 'aaaa2222-1111-4111-8111-111111111111';
    const bizA2 = 'aaaa3333-1111-4111-8111-111111111111';
    const bizB1 = 'bbbb2222-1111-4111-8111-111111111111';

    await client.query(
      `INSERT INTO auth.users (id, email) VALUES ($1, 'owner@shop.local'), ($2, 'manager@shop.local'), ($3, 'cashier@shop.local'), ($4, 'outsider@shop.local') ON CONFLICT DO NOTHING`,
      [ownerId, managerId, cashierId, outsiderId],
    );

    await client.query(
      `INSERT INTO public.organizations (id, name) VALUES ($1, 'Shop A'), ($2, 'Shop B')`,
      [orgA, orgB],
    );
    await client.query(
      `INSERT INTO public.businesses (id, org_id, name, type, code) VALUES
        ($1, $4, 'A1', 'shoe', 'A101'),
        ($2, $4, 'A2', 'nursery', 'A201'),
        ($3, $5, 'B1', 'shoe', 'B101')`,
      [bizA1, bizA2, bizB1, orgA, orgB],
    );
    await client.query(
      `INSERT INTO public.profiles (user_id, org_id, display_name, username) VALUES
        ($1, $5, 'Owner', 'owner'),
        ($2, $5, 'Manager', 'manager'),
        ($3, $5, 'Cashier', 'cashier'),
        ($4, $6, 'Outsider', 'outsider')`,
      [ownerId, managerId, cashierId, outsiderId, orgA, orgB],
    );
    await client.query(
      `INSERT INTO public.memberships (user_id, org_id, business_id, role, permissions) VALUES
        ($1, $5, NULL, 'owner', '{}'::jsonb),
        ($2, $5, $7, 'manager', '{"can_edit_products":true,"can_adjust_stock":true,"can_bill":true}'::jsonb),
        ($3, $5, $7, 'cashier', '{"can_bill":true}'::jsonb),
        ($4, $6, NULL, 'owner', '{}'::jsonb)`,
      [ownerId, managerId, cashierId, outsiderId, orgA, orgB, bizA1],
    );

    const asUser = async (userId, fn) => {
      await client.query('BEGIN');
      await client.query(`SET LOCAL ROLE authenticated`);
      await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId]);
      try {
        return await fn();
      } finally {
        await client.query('ROLLBACK');
      }
    };

    const prodId = 'cccc1111-1111-4111-8111-111111111111';
    const varId = 'dddd1111-1111-4111-8111-111111111111';
    const movId = 'eeee1111-1111-4111-8111-111111111111';
    const now = new Date().toISOString();

    // (a) Reproduce exact client camelCase payload pushed via silentSync -> sync_push
    const camelBatch = [
      {
        id: prodId,
        table: 'products',
        op: 'upsert',
        payload: {
          id: prodId,
          businessId: bizA1,
          categoryId: null,
          name: 'Client Sandal',
          brand: 'Bata',
          imageDataUrl: null,
          quickSell: true,
          active: true,
          createdAt: now,
          updatedAt: now,
        },
      },
      {
        id: varId,
        table: 'variants',
        op: 'upsert',
        payload: {
          id: varId,
          productId: prodId,
          businessId: bizA1,
          sku: 'SS123456',
          barcode: 'SS123456',
          attributes: { size: '8' },
          mrpPaise: 59900,
          pricePaise: 49900,
          minPricePaise: 40000,
          costPaise: 30000,
          reorderLevel: 5,
          active: true,
          createdAt: now,
          updatedAt: now,
        },
      },
      {
        id: movId,
        table: 'stock_movements',
        op: 'insert',
        payload: {
          id: movId,
          businessId: bizA1,
          variantId: varId,
          qtyDelta: 10,
          reason: 'opening',
          refId: null,
          note: 'Opening stock',
          createdBy: ownerId,
          deviceId: null,
          createdAt: now,
          updatedAt: now,
        },
      },
    ];

    const camelRes = await asUser(ownerId, async () => {
      const r = await client.query(`SELECT public.sync_push($1::jsonb) AS res`, [
        JSON.stringify(camelBatch),
      ]);
      return r.rows[0].res;
    });
    console.log('Repro (a) client camelCase batch as OWNER:', JSON.stringify(camelRes, null, 2));

    // (b) Reproduce snake_case stock_movements failure (column "kind" does not exist)
    const snakeBatch = [
      {
        id: prodId,
        table: 'products',
        op: 'upsert',
        payload: {
          id: prodId,
          business_id: bizA1,
          category_id: null,
          name: 'Snake Sandal',
          brand: 'Bata',
          image_path: null,
          quick_sell: true,
          active: true,
          created_at: now,
          updated_at: now,
        },
      },
      {
        id: varId,
        table: 'variants',
        op: 'upsert',
        payload: {
          id: varId,
          product_id: prodId,
          business_id: bizA1,
          sku: 'SS123456',
          barcode: 'SS123456',
          attributes: { size: '8' },
          mrp_paise: 59900,
          price_paise: 49900,
          min_price_paise: 40000,
          cost_paise: 30000,
          reorder_level: 5,
          active: true,
          created_at: now,
          updated_at: now,
        },
      },
      {
        id: movId,
        table: 'stock_movements',
        op: 'insert',
        payload: {
          id: movId,
          business_id: bizA1,
          variant_id: varId,
          qty_delta: 10,
          reason: 'opening',
          ref_id: null,
          note: 'Opening stock',
          created_by: ownerId,
          device_id: null,
          created_at: now,
          updated_at: now,
        },
      },
    ];

    for (const [label, uid] of [
      ['OWNER (all businesses NULL)', ownerId],
      ['MANAGER (bizA1)', managerId],
      ['CASHIER (bizA1)', cashierId],
      ['OUTSIDER (orgB)', outsiderId],
    ]) {
      const r = await asUser(uid, async () => {
        const q = await client.query(`SELECT public.sync_push($1::jsonb) AS res`, [
          JSON.stringify(snakeBatch),
        ]);
        return q.rows[0].res;
      });
      console.log(`Repro (b) snake_case batch as ${label}:`, JSON.stringify(r));
    }

    // Assert the three live failures are reproduced today:
    assert.match(camelRes[0].reason, /row-level security policy for table "products"/);
    assert.match(camelRes[1].reason, /row-level security policy for table "variants"/);
    assert.match(camelRes[2].reason, /column "kind" of relation "stock_movements" does not exist/);
    console.log('REPRODUCED_ALL_3_LIVE_ERRORS_SUCCESSFULLY');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
