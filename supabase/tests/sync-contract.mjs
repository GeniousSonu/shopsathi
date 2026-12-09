import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import pg from 'pg';
import { toServerRow } from '../../packages/shared/dist/index.js';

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
      CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text);
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN CREATE ROLE supabase_auth_admin NOLOGIN; END IF;
      END $$;
      GRANT USAGE ON SCHEMA public, auth TO authenticated, anon, service_role, supabase_auth_admin;
    `);

    const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
    for (const file of fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      await client.query(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
    }
    await client.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;`,
    );

    const ownerId = '11111111-1111-4111-8111-111111111111';
    const managerId = '22222222-2222-4222-8222-222222222222';
    const cashierId = '33333333-3333-4333-8333-333333333333';
    const orgId = 'aaaa1111-1111-4111-8111-111111111111';
    const bizId = 'aaaa2222-1111-4111-8111-111111111111';

    await client.query(
      `INSERT INTO auth.users (id, email) VALUES ($1,'o@t'),($2,'m@t'),($3,'c@t') ON CONFLICT (id) DO NOTHING`,
      [ownerId, managerId, cashierId],
    );
    await client.query(`INSERT INTO public.organizations (id, name) VALUES ($1,'Contract Shop')`, [
      orgId,
    ]);
    await client.query(
      `INSERT INTO public.businesses (id, org_id, name, type, code) VALUES ($1,$2,'Main','shoe','CON1')`,
      [bizId, orgId],
    );
    await client.query(
      `INSERT INTO public.profiles (user_id, org_id, display_name, username) VALUES ($1,$4,'Owner','owner'),($2,$4,'Mgr','mgr'),($3,$4,'Cash','cash')`,
      [ownerId, managerId, cashierId, orgId],
    );
    await client.query(
      `INSERT INTO public.memberships (user_id, org_id, business_id, role, permissions) VALUES
        ($1, $4, NULL, 'owner', '{}'::jsonb),
        ($2, $4, $5, 'manager', '{"can_edit_products":true,"can_bill":true,"can_adjust_stock":true,"can_manage_customers":true,"can_return":true,"can_adjust_coins":true}'::jsonb),
        ($3, $4, $5, 'cashier', '{"can_bill":true}'::jsonb)`,
      [ownerId, managerId, cashierId, orgId, bizId],
    );

    const now = new Date().toISOString();
    const catId = 'c0000001-0000-4000-8000-000000000001';
    const devId = 'd0000001-0000-4000-8000-000000000001';
    const imgId = 'e1000001-0000-4000-8000-000000000001';
    const prodId = 'e0000001-0000-4000-8000-000000000001';
    const varIds = [
      'f0000001-0000-4000-8000-000000000001',
      'f0000001-0000-4000-8000-000000000002',
      'f0000001-0000-4000-8000-000000000003',
    ];
    const custId = 'a1000001-0000-4000-8000-000000000001';
    const billId = 'b1000001-0000-4000-8000-000000000001';
    const biId = 'b2000001-0000-4000-8000-000000000001';
    const payId = 'b3000001-0000-4000-8000-000000000001';
    const smOpenId = 'b4000001-0000-4000-8000-000000000001';
    const coinId = 'b5000001-0000-4000-8000-000000000001';
    const credId = 'b6000001-0000-4000-8000-000000000001';
    const retId = 'b7000001-0000-4000-8000-000000000001';
    const riId = 'b8000001-0000-4000-8000-000000000001';

    const ownerRows = [
      [
        'categories',
        catId,
        { id: catId, businessId: bizId, name: 'Sandals', createdAt: now, updatedAt: now },
      ],
      [
        'devices',
        devId,
        {
          id: devId,
          businessId: bizId,
          name: 'Phone1',
          code: 'P1',
          lastSequence: 1,
          createdAt: now,
          updatedAt: now,
        },
      ],
      [
        'product_images',
        imgId,
        {
          id: imgId,
          orgId,
          businessId: bizId,
          productId: null,
          variantId: null,
          path: `${orgId}/${bizId}/products/${imgId}.webp`,
          thumbPath: `${orgId}/${bizId}/products/${imgId}_t.webp`,
          bytes: 20480,
          width: 800,
          height: 800,
          mime: 'image/webp',
          sha256: 'abc123',
          createdBy: ownerId,
          createdAt: now,
          updatedAt: now,
          status: 'pending',
        },
      ],
      [
        'business_vocab',
        'b9000001-0000-4000-8000-000000000001',
        {
          id: 'b9000001-0000-4000-8000-000000000001',
          orgId,
          businessId: bizId,
          kind: 'brand',
          value: 'Sparx',
          usesCount: 2,
          createdAt: now,
          updatedAt: now,
        },
      ],
      [
        'products',
        prodId,
        {
          id: prodId,
          businessId: bizId,
          categoryId: catId,
          name: 'Bata Sandal',
          brand: 'Bata',
          imageDataUrl: null,
          imageId: imgId,
          quickSell: true,
          active: true,
          createdAt: now,
          updatedAt: now,
        },
      ],
      ...varIds.map((vid, idx) => [
        'variants',
        vid,
        {
          id: vid,
          productId: prodId,
          businessId: bizId,
          sku: '',
          barcode: `SS100${idx}`,
          attributes: { size: String(7 + idx) },
          mrpPaise: 59900,
          pricePaise: 49900,
          minPricePaise: 40000,
          costPaise: 30000,
          reorderLevel: 5,
          imageId: idx === 1 ? imgId : null,
          active: true,
          createdAt: now,
          updatedAt: now,
        },
      ]),
      [
        'stock_movements',
        smOpenId,
        {
          id: smOpenId,
          businessId: bizId,
          variantId: varIds[0],
          qtyDelta: 10,
          kind: 'opening',
          refId: null,
          note: 'Open',
          createdBy: ownerId,
          deviceId: devId,
          createdAt: now,
          updatedAt: now,
        },
      ],
      [
        'customers',
        custId,
        {
          id: custId,
          orgId,
          phone: '+919876543210',
          name: 'Raju',
          whatsappOk: true,
          consentAt: now,
          notes: '',
          anonymizedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      [
        'bills',
        billId,
        {
          id: billId,
          businessId: bizId,
          billNo: 'CON1-001',
          deviceId: devId,
          customerId: custId,
          subtotalPaise: 49900,
          itemDiscountPaise: 0,
          billDiscountPaise: 0,
          coinRedeemed: 0,
          coinDiscountPaise: 0,
          roundOffPaise: 0,
          totalPaise: 49900,
          status: 'completed',
          approvedBy: null,
          publicToken: 'pubtok1',
          createdBy: ownerId,
          createdAt: now,
          updatedAt: now,
        },
      ],
      [
        'bill_items',
        biId,
        {
          id: biId,
          billId,
          businessId: bizId,
          variantId: varIds[0],
          nameSnapshot: 'Bata Sandal',
          barcodeSnapshot: 'SS1000',
          attributesSnapshot: { size: '7' },
          qty: 1,
          mrpPaise: 59900,
          unitPricePaise: 49900,
          discountPaise: 0,
          lineTotalPaise: 49900,
          costSnapshotPaise: 30000,
          createdAt: now,
          updatedAt: now,
        },
      ],
      [
        'payments',
        payId,
        {
          id: payId,
          billId,
          businessId: bizId,
          method: 'cash',
          amountPaise: 49900,
          reference: '',
          createdAt: now,
          updatedAt: now,
        },
      ],
      [
        'coin_ledger',
        coinId,
        {
          id: coinId,
          orgId,
          customerId: custId,
          businessId: bizId,
          billId,
          type: 'earn',
          coins: 8,
          note: '',
          createdBy: ownerId,
          createdAt: now,
          updatedAt: now,
        },
      ],
      [
        'credit_ledger',
        credId,
        {
          id: credId,
          orgId,
          customerId: custId,
          businessId: bizId,
          type: 'charge',
          amountPaise: 1000,
          billId,
          note: '',
          createdBy: ownerId,
          createdAt: now,
          updatedAt: now,
        },
      ],
      [
        'returns',
        retId,
        {
          id: retId,
          businessId: bizId,
          originalBillId: billId,
          refundMethod: 'cash',
          refundPaise: 49900,
          reason: 'Size issue',
          approvedBy: null,
          createdBy: ownerId,
          createdAt: now,
          updatedAt: now,
        },
      ],
      [
        'return_items',
        riId,
        {
          id: riId,
          returnId: retId,
          businessId: bizId,
          billItemId: biId,
          variantId: varIds[0],
          qty: 1,
          refundPaise: 49900,
          restock: true,
          damaged: false,
          createdAt: now,
          updatedAt: now,
        },
      ],
    ];

    const pushAs = async (uid, batch) => {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE authenticated');
      await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid]);
      const r = await client.query(`SELECT public.sync_push($1::jsonb, 1) AS res`, [
        JSON.stringify(batch),
      ]);
      await client.query('COMMIT');
      return r.rows[0].res;
    };

    const ownerBatch = ownerRows.map(([table, id, raw]) => ({
      id,
      table,
      op: 'upsert',
      payload: toServerRow(table, raw),
    }));

    const ownerRes = await pushAs(ownerId, ownerBatch);
    assert.equal(ownerRes.results.length, ownerBatch.length);
    for (const item of ownerRes.results) {
      assert.equal(item.status, 'ok', `Owner push failed for ${item.table}: ${item.reason}`);
    }

    // Verify sync_pull returns pushed rows
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE authenticated');
    await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [ownerId]);
    const pullRes = await client.query(`SELECT public.sync_pull('{}'::jsonb, 50, 1) AS res`);
    await client.query('ROLLBACK');
    assert.equal(pullRes.rows[0].res.changes.variants.length, 3);
    assert.equal(pullRes.rows[0].res.changes.stock_movements[0].reason, 'opening');

    // Verify cashier allowed bill, denied product edit
    const cashBillId = 'b1000002-0000-4000-8000-000000000002';
    const cashProdId = 'e0000002-0000-4000-8000-000000000002';
    const cashRes = await pushAs(cashierId, [
      {
        id: cashBillId,
        table: 'bills',
        op: 'insert',
        payload: toServerRow('bills', {
          id: cashBillId,
          businessId: bizId,
          billNo: 'CON1-002',
          deviceId: devId,
          customerId: null,
          subtotalPaise: 49900,
          itemDiscountPaise: 0,
          billDiscountPaise: 0,
          coinRedeemed: 0,
          coinDiscountPaise: 0,
          roundOffPaise: 0,
          totalPaise: 49900,
          status: 'completed',
          approvedBy: null,
          publicToken: 'pubtok2',
          createdBy: cashierId,
          createdAt: now,
          updatedAt: now,
        }),
      },
      {
        id: cashProdId,
        table: 'products',
        op: 'upsert',
        payload: toServerRow('products', {
          id: cashProdId,
          businessId: bizId,
          categoryId: null,
          name: 'Blocked',
          brand: '',
          imageDataUrl: null,
          quickSell: false,
          active: true,
          createdAt: now,
          updatedAt: now,
        }),
      },
    ]);
    assert.equal(cashRes.results[0].status, 'ok');
    assert.equal(cashRes.results[1].status, 'rejected');
    assert.equal(cashRes.results[1].sqlstate, '42501');

    // Verify unknown key tolerance + drift counter
    const driftProdId = 'e0000003-0000-4000-8000-000000000003';
    const driftRes = await pushAs(managerId, [
      {
        id: driftProdId,
        table: 'products',
        op: 'upsert',
        payload: {
          ...toServerRow('products', {
            id: driftProdId,
            businessId: bizId,
            categoryId: null,
            name: 'DriftTest',
            brand: '',
            imageDataUrl: null,
            quickSell: false,
            active: true,
            createdAt: now,
            updatedAt: now,
          }),
          unexpected_extra_key: 'ignored',
        },
      },
    ]);
    assert.equal(driftRes.results[0].status, 'ok');
    const driftRow = await client.query(
      `SELECT hit_count FROM public.sync_drift_counters WHERE table_name='products' AND key_name='unexpected_extra_key'`,
    );
    assert.equal(Number(driftRow.rows[0].hit_count), 1);

    console.log(
      `SYNC_CONTRACT_PASSED: ${ownerBatch.length} owner rows + cashier allow/deny + unknown-key drift counter verified.`,
    );
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
