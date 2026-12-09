import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import pg from 'pg';
import { SYNCED_TABLES } from '../../packages/shared/dist/index.js';

const { Client } = pg;
const DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:54329/tillivo_test';

// Matrix policy expectation table covering EVERY synced table
const TABLE_SPECS = {
  businesses: {
    scope: 'org_or_biz',
    insertPerm: 'owner_only',
    updatePerm: 'can_manage_businesses',
    deletePerm: 'owner_only',
  },
  categories: {
    scope: 'biz',
    insertPerm: 'can_edit_products',
    updatePerm: 'can_edit_products',
    deletePerm: 'can_edit_products',
  },
  devices: {
    scope: 'biz',
    insertPerm: 'biz_access',
    updatePerm: 'biz_access',
    deletePerm: 'denied',
  },
  product_images: {
    scope: 'biz',
    insertPerm: 'can_edit_products',
    updatePerm: 'can_edit_products',
    deletePerm: 'denied',
  },
  business_vocab: {
    scope: 'biz',
    insertPerm: 'can_edit_products',
    updatePerm: 'can_edit_products',
    deletePerm: 'can_edit_products',
  },
  products: {
    scope: 'biz',
    insertPerm: 'can_edit_products',
    updatePerm: 'can_edit_products',
    deletePerm: 'can_edit_products',
  },
  variants: {
    scope: 'biz',
    insertPerm: 'can_edit_products',
    updatePerm: 'can_edit_products',
    deletePerm: 'can_edit_products',
  },
  customers: {
    scope: 'org',
    insertPerm: 'can_manage_customers',
    updatePerm: 'can_manage_customers',
    deletePerm: 'denied',
  },
  bills: {
    scope: 'biz',
    insertPerm: 'can_bill',
    updatePerm: 'can_void_bill',
    deletePerm: 'denied',
  },
  bill_items: { scope: 'biz', insertPerm: 'can_bill', updatePerm: 'denied', deletePerm: 'denied' },
  payments: { scope: 'biz', insertPerm: 'can_bill', updatePerm: 'denied', deletePerm: 'denied' },
  stock_movements: {
    scope: 'biz',
    insertPerm: 'can_bill|can_adjust_stock|can_edit_products|can_return',
    updatePerm: 'denied',
    deletePerm: 'denied',
  },
  coin_ledger: {
    scope: 'org',
    insertPerm: 'can_bill|can_adjust_coins|can_return',
    updatePerm: 'denied',
    deletePerm: 'denied',
  },
  credit_ledger: {
    scope: 'org',
    insertPerm: 'can_bill|can_manage_customers|can_return',
    updatePerm: 'denied',
    deletePerm: 'denied',
  },
  returns: { scope: 'biz', insertPerm: 'can_return', updatePerm: 'denied', deletePerm: 'denied' },
  return_items: {
    scope: 'biz',
    insertPerm: 'can_return',
    updatePerm: 'denied',
    deletePerm: 'denied',
  },
  audit_log: { scope: 'org', insertPerm: 'org_member', updatePerm: 'denied', deletePerm: 'denied' },
};

async function main() {
  // Enforce every synced table has matrix coverage
  for (const t of SYNCED_TABLES) {
    assert.ok(TABLE_SPECS[t], `Synced table "${t}" is missing from RLS matrix TABLE_SPECS!`);
  }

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

    const ids = {
      owner: '10000000-0000-4000-8000-000000000001',
      mgrAll: '10000000-0000-4000-8000-000000000002',
      mgrA1: '10000000-0000-4000-8000-000000000003',
      cashierA1: '10000000-0000-4000-8000-000000000004',
      disabledStaff: '10000000-0000-4000-8000-000000000005',
      outsider: '10000000-0000-4000-8000-000000000006',
      orgA: '20000000-0000-4000-8000-000000000001',
      orgB: '20000000-0000-4000-8000-000000000002',
      bizA1: '30000000-0000-4000-8000-000000000001',
      bizA2: '30000000-0000-4000-8000-000000000002',
      bizB1: '30000000-0000-4000-8000-000000000003',
    };

    await client.query(
      `INSERT INTO auth.users (id, email) VALUES ($1,'o@a'),($2,'ma@a'),($3,'m1@a'),($4,'c1@a'),($5,'d@a'),($6,'x@b') ON CONFLICT (id) DO NOTHING`,
      [ids.owner, ids.mgrAll, ids.mgrA1, ids.cashierA1, ids.disabledStaff, ids.outsider],
    );
    await client.query(
      `INSERT INTO public.organizations (id, name) VALUES ($1,'OrgA'),($2,'OrgB')`,
      [ids.orgA, ids.orgB],
    );
    await client.query(
      `INSERT INTO public.businesses (id, org_id, name, type, code) VALUES ($1,$4,'A1','shoe','A1'),($2,$4,'A2','nursery','A2'),($3,$5,'B1','shoe','B1')`,
      [ids.bizA1, ids.bizA2, ids.bizB1, ids.orgA, ids.orgB],
    );
    await client.query(
      `INSERT INTO public.profiles (user_id, org_id, display_name, username) VALUES ($1,$7,'Owner','owner'),($2,$7,'MgrAll','mgrall'),($3,$7,'MgrA1','mgra1'),($4,$7,'Cashier','cashier'),($5,$7,'Disabled','disabled'),($6,$8,'Outsider','outsider')`,
      [
        ids.owner,
        ids.mgrAll,
        ids.mgrA1,
        ids.cashierA1,
        ids.disabledStaff,
        ids.outsider,
        ids.orgA,
        ids.orgB,
      ],
    );
    await client.query(
      `INSERT INTO public.memberships (user_id, org_id, business_id, role, active, permissions) VALUES
        ($1, $7, NULL, 'owner', true, '{}'::jsonb),
        ($2, $7, NULL, 'manager', true, '{"can_edit_products":true,"can_bill":true,"can_void_bill":true,"can_adjust_stock":true,"can_manage_customers":true,"can_adjust_coins":true,"can_return":true,"can_manage_businesses":true}'::jsonb),
        ($3, $7, $9, 'manager', true, '{"can_edit_products":true,"can_bill":true,"can_void_bill":true,"can_adjust_stock":true,"can_manage_customers":true,"can_adjust_coins":true,"can_return":true}'::jsonb),
        ($4, $7, $9, 'cashier', true, '{"can_bill":true}'::jsonb),
        ($5, $7, $9, 'manager', false, '{"can_edit_products":true,"can_bill":true}'::jsonb),
        ($6, $8, NULL, 'owner', true, '{}'::jsonb)`,
      [
        ids.owner,
        ids.mgrAll,
        ids.mgrA1,
        ids.cashierA1,
        ids.disabledStaff,
        ids.outsider,
        ids.orgA,
        ids.orgB,
        ids.bizA1,
      ],
    );

    // Seed parent records in A1 (target) and A2 (other business) for SELECT/UPDATE/DELETE tests
    const seed = {
      catA1: '40000000-0000-4000-8000-000000000001',
      devA1: '40000000-0000-4000-8000-000000000002',
      piA1: '40000000-0000-4000-8000-000000000015',
      bvA1: '40000000-0000-4000-8000-000000000016',
      prodA1: '40000000-0000-4000-8000-000000000003',
      varA1: '40000000-0000-4000-8000-000000000004',
      custA: '40000000-0000-4000-8000-000000000005',
      billA1: '40000000-0000-4000-8000-000000000006',
      biA1: '40000000-0000-4000-8000-000000000007',
      payA1: '40000000-0000-4000-8000-000000000008',
      smA1: '40000000-0000-4000-8000-000000000009',
      coinA1: '40000000-0000-4000-8000-000000000010',
      credA1: '40000000-0000-4000-8000-000000000011',
      retA1: '40000000-0000-4000-8000-000000000012',
      riA1: '40000000-0000-4000-8000-000000000013',
      audA1: '40000000-0000-4000-8000-000000000014',
    };
    await client.query(
      `INSERT INTO public.categories (id, business_id, name) VALUES ($1,$2,'Shoes')`,
      [seed.catA1, ids.bizA1],
    );
    await client.query(
      `INSERT INTO public.devices (id, business_id, name, code) VALUES ($1,$2,'Counter1','D1')`,
      [seed.devA1, ids.bizA1],
    );
    await client.query(
      `INSERT INTO public.product_images (id, org_id, business_id, path, thumb_path, bytes, width, height, mime, sha256, created_by) VALUES ($1,$2,$3,'o/b/p.webp','o/b/p_t.webp',1024,800,800,'image/webp','abc',$4)`,
      [seed.piA1, ids.orgA, ids.bizA1, ids.owner],
    );
    await client.query(
      `INSERT INTO public.business_vocab (id, org_id, business_id, kind, value, uses_count) VALUES ($1,$2,$3,'brand','Bata',3)`,
      [seed.bvA1, ids.orgA, ids.bizA1],
    );
    await client.query(`INSERT INTO public.products (id, business_id, name) VALUES ($1,$2,'P1')`, [
      seed.prodA1,
      ids.bizA1,
    ]);
    await client.query(
      `INSERT INTO public.variants (id, product_id, business_id, sku, barcode, mrp_paise, price_paise) VALUES ($1,$2,$3,'S1','B1',10000,9000)`,
      [seed.varA1, seed.prodA1, ids.bizA1],
    );
    await client.query(
      `INSERT INTO public.customers (id, org_id, phone, name) VALUES ($1,$2,'+919876543210','Cust')`,
      [seed.custA, ids.orgA],
    );
    await client.query(
      `INSERT INTO public.bills (id, business_id, bill_no, subtotal_paise, total_paise, public_token, created_by) VALUES ($1,$2,'A1-001',9000,9000,'tok1',$3)`,
      [seed.billA1, ids.bizA1, ids.owner],
    );
    await client.query(
      `INSERT INTO public.bill_items (id, bill_id, business_id, variant_id, name_snapshot, barcode_snapshot, qty, mrp_paise, unit_price_paise, line_total_paise) VALUES ($1,$2,$3,$4,'P1','B1',1,10000,9000,9000)`,
      [seed.biA1, seed.billA1, ids.bizA1, seed.varA1],
    );
    await client.query(
      `INSERT INTO public.payments (id, bill_id, business_id, method, amount_paise) VALUES ($1,$2,$3,'cash',9000)`,
      [seed.payA1, seed.billA1, ids.bizA1],
    );
    await client.query(
      `INSERT INTO public.stock_movements (id, business_id, variant_id, qty_delta, reason, created_by) VALUES ($1,$2,$3,5,'opening',$4)`,
      [seed.smA1, ids.bizA1, seed.varA1, ids.owner],
    );
    await client.query(
      `INSERT INTO public.coin_ledger (id, org_id, customer_id, business_id, type, coins, created_by) VALUES ($1,$2,$3,$4,'earn',10,$5)`,
      [seed.coinA1, ids.orgA, seed.custA, ids.bizA1, ids.owner],
    );
    await client.query(
      `INSERT INTO public.credit_ledger (id, org_id, customer_id, business_id, type, amount_paise, created_by) VALUES ($1,$2,$3,$4,'charge',1000,$5)`,
      [seed.credA1, ids.orgA, seed.custA, ids.bizA1, ids.owner],
    );
    await client.query(
      `INSERT INTO public.returns (id, business_id, original_bill_id, refund_method, refund_paise, created_by) VALUES ($1,$2,$3,'cash',1000,$4)`,
      [seed.retA1, ids.bizA1, seed.billA1, ids.owner],
    );
    await client.query(
      `INSERT INTO public.return_items (id, return_id, business_id, bill_item_id, variant_id, qty, refund_paise) VALUES ($1,$2,$3,$4,$5,1,1000)`,
      [seed.riA1, seed.retA1, ids.bizA1, seed.biA1, seed.varA1],
    );
    await client.query(
      `INSERT INTO public.audit_log (id, org_id, business_id, actor, action, entity) VALUES ($1,$2,$3,$4,'test','bill')`,
      [seed.audA1, ids.orgA, ids.bizA1, ids.owner],
    );

    const actors = [
      { key: 'owner', id: ids.owner, scope: 'all', perms: ['*'], active: true },
      {
        key: 'mgrAll',
        id: ids.mgrAll,
        scope: 'all',
        perms: [
          'can_edit_products',
          'can_bill',
          'can_void_bill',
          'can_adjust_stock',
          'can_manage_customers',
          'can_adjust_coins',
          'can_return',
          'can_manage_businesses',
        ],
        active: true,
      },
      {
        key: 'mgrA1',
        id: ids.mgrA1,
        scope: 'a1',
        perms: [
          'can_edit_products',
          'can_bill',
          'can_void_bill',
          'can_adjust_stock',
          'can_manage_customers',
          'can_adjust_coins',
          'can_return',
        ],
        active: true,
      },
      { key: 'cashierA1', id: ids.cashierA1, scope: 'a1', perms: ['can_bill'], active: true },
      { key: 'disabledStaff', id: ids.disabledStaff, scope: 'a1', perms: [], active: false },
      { key: 'outsider', id: ids.outsider, scope: 'other', perms: [], active: true },
    ];

    const seedIdFor = {
      businesses: ids.bizA1,
      categories: seed.catA1,
      devices: seed.devA1,
      product_images: seed.piA1,
      business_vocab: seed.bvA1,
      products: seed.prodA1,
      variants: seed.varA1,
      customers: seed.custA,
      bills: seed.billA1,
      bill_items: seed.biA1,
      payments: seed.payA1,
      stock_movements: seed.smA1,
      coin_ledger: seed.coinA1,
      credit_ledger: seed.credA1,
      returns: seed.retA1,
      return_items: seed.riA1,
      audit_log: seed.audA1,
    };

    const canPerm = (actor, permSpec) => {
      if (!actor.active || actor.scope === 'other') return false;
      if (permSpec === 'denied') return false;
      if (permSpec === 'owner_only') return actor.key === 'owner';
      if (actor.key === 'owner') return true;
      if (permSpec === 'org_member' || permSpec === 'biz_access') return true;
      return permSpec.split('|').some((p) => actor.perms.includes(p));
    };

    const insertSqlFor = (table, newId) => {
      switch (table) {
        case 'businesses':
          return [
            `INSERT INTO public.businesses (id, org_id, name, type, code) VALUES ($1,$2,'NewBiz','shoe',$3)`,
            [newId, ids.orgA, newId.slice(0, 6)],
          ];
        case 'categories':
          return [
            `INSERT INTO public.categories (id, business_id, name) VALUES ($1,$2,'Cat')`,
            [newId, ids.bizA1],
          ];
        case 'devices':
          return [
            `INSERT INTO public.devices (id, business_id, name, code) VALUES ($1,$2,'Dev',$3)`,
            [newId, ids.bizA1, newId.slice(0, 6)],
          ];
        case 'product_images':
          return [
            `INSERT INTO public.product_images (id, org_id, business_id, path, thumb_path, bytes, width, height, mime, sha256, created_by) VALUES ($1,$2,$3,$4,$4,1024,800,800,'image/webp','sha',$5)`,
            [newId, ids.orgA, ids.bizA1, `o/b/${newId}.webp`, ids.owner],
          ];
        case 'business_vocab':
          return [
            `INSERT INTO public.business_vocab (id, org_id, business_id, kind, value, uses_count) VALUES ($1,$2,$3,'brand',$4,1)`,
            [newId, ids.orgA, ids.bizA1, `Brand-${newId.slice(0, 6)}`],
          ];
        case 'products':
          return [
            `INSERT INTO public.products (id, business_id, name) VALUES ($1,$2,'Prod')`,
            [newId, ids.bizA1],
          ];
        case 'variants':
          return [
            `INSERT INTO public.variants (id, product_id, business_id, sku, barcode, mrp_paise, price_paise) VALUES ($1,$2,$3,$4,$4,1000,900)`,
            [newId, seed.prodA1, ids.bizA1, newId.slice(0, 8)],
          ];
        case 'customers':
          return [
            `INSERT INTO public.customers (id, org_id, phone, name) VALUES ($1,$2,$3,'C')`,
            [newId, ids.orgA, `+9199${newId.replace(/-/g, '').slice(0, 8)}`],
          ];
        case 'bills':
          return [
            `INSERT INTO public.bills (id, business_id, bill_no, subtotal_paise, total_paise, public_token, created_by) VALUES ($1,$2,$3,100,100,$3,$4)`,
            [newId, ids.bizA1, newId.slice(0, 8), ids.owner],
          ];
        case 'bill_items':
          return [
            `INSERT INTO public.bill_items (id, bill_id, business_id, variant_id, name_snapshot, barcode_snapshot, qty, mrp_paise, unit_price_paise, line_total_paise) VALUES ($1,$2,$3,$4,'P','B1',1,100,100,100)`,
            [newId, seed.billA1, ids.bizA1, seed.varA1],
          ];
        case 'payments':
          return [
            `INSERT INTO public.payments (id, bill_id, business_id, method, amount_paise) VALUES ($1,$2,$3,'cash',100)`,
            [newId, seed.billA1, ids.bizA1],
          ];
        case 'stock_movements':
          return [
            `INSERT INTO public.stock_movements (id, business_id, variant_id, qty_delta, reason, created_by) VALUES ($1,$2,$3,1,'adjust',$4)`,
            [newId, ids.bizA1, seed.varA1, ids.owner],
          ];
        case 'coin_ledger':
          return [
            `INSERT INTO public.coin_ledger (id, org_id, customer_id, business_id, type, coins, created_by) VALUES ($1,$2,$3,$4,'earn',1,$5)`,
            [newId, ids.orgA, seed.custA, ids.bizA1, ids.owner],
          ];
        case 'credit_ledger':
          return [
            `INSERT INTO public.credit_ledger (id, org_id, customer_id, business_id, type, amount_paise, created_by) VALUES ($1,$2,$3,$4,'charge',100,$5)`,
            [newId, ids.orgA, seed.custA, ids.bizA1, ids.owner],
          ];
        case 'returns':
          return [
            `INSERT INTO public.returns (id, business_id, original_bill_id, refund_method, refund_paise, created_by) VALUES ($1,$2,$3,'cash',100,$4)`,
            [newId, ids.bizA1, seed.billA1, ids.owner],
          ];
        case 'return_items':
          return [
            `INSERT INTO public.return_items (id, return_id, business_id, bill_item_id, variant_id, qty, refund_paise) VALUES ($1,$2,$3,$4,$5,1,100)`,
            [newId, seed.retA1, ids.bizA1, seed.biA1, seed.varA1],
          ];
        case 'audit_log':
          return [
            `INSERT INTO public.audit_log (id, org_id, business_id, actor, action, entity) VALUES ($1,$2,$3,$4,'a','b')`,
            [newId, ids.orgA, ids.bizA1, ids.owner],
          ];
      }
    };

    let cases = 0;
    for (const table of SYNCED_TABLES) {
      const spec = TABLE_SPECS[table];
      for (const actor of actors) {
        const sid = seedIdFor[table];

        // 1. SELECT
        await client.query('BEGIN');
        await client.query('SET LOCAL ROLE authenticated');
        await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [actor.id]);
        const sel = await client.query(
          `SELECT count(*)::int AS c FROM public.${table} WHERE id = $1`,
          [sid],
        );
        await client.query('ROLLBACK');
        const expectSelect = actor.active && actor.scope !== 'other' ? 1 : 0;
        assert.equal(sel.rows[0].c, expectSelect, `SELECT ${table} as ${actor.key}`);
        cases++;

        // 2. INSERT
        const newId = `99999999-0000-4000-8000-${String(cases).padStart(12, '0')}`;
        const [insSql, insParams] = insertSqlFor(table, newId);
        await client.query('BEGIN');
        await client.query('SET LOCAL ROLE authenticated');
        await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [actor.id]);
        let insOk = false;
        try {
          await client.query(insSql, insParams);
          insOk = true;
        } catch {
          insOk = false;
        }
        await client.query('ROLLBACK');
        assert.equal(insOk, canPerm(actor, spec.insertPerm), `INSERT ${table} as ${actor.key}`);
        cases++;

        // 3. UPDATE
        await client.query('BEGIN');
        await client.query('SET LOCAL ROLE authenticated');
        await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [actor.id]);
        let updCount = 0;
        try {
          const upd = await client.query(
            `UPDATE public.${table} SET updated_at = now() WHERE id = $1`,
            [sid],
          );
          updCount = upd.rowCount ?? 0;
        } catch {
          updCount = 0;
        }
        await client.query('ROLLBACK');
        assert.equal(
          updCount > 0,
          canPerm(actor, spec.updatePerm),
          `UPDATE ${table} as ${actor.key}`,
        );
        cases++;

        // 4. DELETE
        await client.query('BEGIN');
        await client.query('SET LOCAL ROLE authenticated');
        await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [actor.id]);
        let delAllowed = false;
        try {
          const del = await client.query(`DELETE FROM public.${table} WHERE id = $1`, [sid]);
          delAllowed = (del.rowCount ?? 0) > 0;
        } catch (err) {
          // FK violation (23503) means RLS allowed the DELETE, only child FK blocked it
          delAllowed = err?.code === '23503';
        }
        await client.query('ROLLBACK');
        assert.equal(
          delAllowed,
          canPerm(actor, spec.deletePerm),
          `DELETE ${table} as ${actor.key}`,
        );
        cases++;
      }
    }

    console.log(
      `RLS_MATRIX_PASSED: ${SYNCED_TABLES.length} tables x ${actors.length} actors x 4 ops = ${cases} matrix assertions passed.`,
    );
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
