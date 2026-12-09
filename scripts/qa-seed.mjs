/**
 * QA-only seed script for local Postgres testing.
 * Never imported by apps/web or shipped in dist.
 * Creates 3 businesses (shoe, nursery, jewellery), 200 products with variants,
 * customers, and sample bills in the local test Postgres database.
 */
import crypto from 'node:crypto';
import pg from 'pg';

const { Client } = pg;
const DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:54329/tillivo_test';

const QA_ORG_ID = '90000000-0000-4000-8000-000000000001';
const QA_OWNER_ID = '90000000-0000-4000-8000-000000000002';

const BUSINESSES = [
  {
    id: '90000000-0000-4000-8000-000000000011',
    name: 'QA Shoe Mart',
    type: 'shoe',
    code: 'QASHOE',
  },
  {
    id: '90000000-0000-4000-8000-000000000012',
    name: 'QA Green Nursery',
    type: 'nursery',
    code: 'QANURS',
  },
  {
    id: '90000000-0000-4000-8000-000000000013',
    name: 'QA Jewel House',
    type: 'jewellery',
    code: 'QAJEWL',
  },
];

async function main() {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO public.organizations (id, name)
       VALUES ($1, 'QA Retail Group')
       ON CONFLICT (id) DO NOTHING`,
      [QA_ORG_ID],
    );
    await client.query(
      `INSERT INTO public.memberships (id, org_id, user_id, business_id, role, active, permissions)
       VALUES ($1, $2, $3, NULL, 'owner', true, '{}'::jsonb)
       ON CONFLICT DO NOTHING`,
      [crypto.randomUUID(), QA_ORG_ID, QA_OWNER_ID],
    );

    for (const biz of BUSINESSES) {
      await client.query(
        `INSERT INTO public.businesses (id, org_id, name, type, code)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [biz.id, QA_ORG_ID, biz.name, biz.type, biz.code],
      );
    }

    // 200 products across the 3 businesses
    for (let i = 1; i <= 200; i++) {
      const biz = BUSINESSES[(i - 1) % BUSINESSES.length];
      const prodId = crypto.randomUUID();
      const varId = crypto.randomUUID();
      const pricePaise = (299 + (i % 20) * 50) * 100;
      await client.query(
        `INSERT INTO public.products (id, business_id, name, brand, quick_sell, active)
         VALUES ($1, $2, $3, $4, $5, true)`,
        [
          prodId,
          biz.id,
          `${biz.type.toUpperCase()} Item ${i}`,
          i % 2 === 0 ? 'Bata' : 'Campus',
          i <= 12,
        ],
      );
      await client.query(
        `INSERT INTO public.variants (id, product_id, business_id, sku, barcode, attributes, mrp_paise, price_paise, cost_paise, reorder_level, active)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, 5, true)`,
        [
          varId,
          prodId,
          biz.id,
          `QA-SKU-${i}`,
          `89090000${String(i).padStart(5, '0')}`,
          JSON.stringify({ size: `UK ${6 + (i % 5)}`, color: i % 2 === 0 ? 'Black' : 'Brown' }),
          pricePaise + 10000,
          pricePaise,
          Math.round(pricePaise * 0.65),
        ],
      );
    }

    for (let c = 1; c <= 10; c++) {
      await client.query(
        `INSERT INTO public.customers (id, org_id, phone, name, whatsapp_ok)
         VALUES ($1, $2, $3, $4, true)
         ON CONFLICT DO NOTHING`,
        [
          crypto.randomUUID(),
          QA_ORG_ID,
          `+9198000000${String(c).padStart(2, '0')}`,
          `QA Customer ${c}`,
        ],
      );
    }

    await client.query('COMMIT');
    console.log('QA_SEED_COMPLETE: 3 businesses, 200 products/variants, 10 customers seeded.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
