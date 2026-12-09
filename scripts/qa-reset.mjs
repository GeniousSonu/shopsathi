/**
 * QA-only reset script for local Postgres testing.
 * Never imported by apps/web or shipped in dist.
 */
import pg from 'pg';

const { Client } = pg;
const DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:54329/tillivo_test';
const QA_ORG_ID = '90000000-0000-4000-8000-000000000001';

async function main() {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query(`DELETE FROM public.organizations WHERE id = $1`, [QA_ORG_ID]);
    console.log('QA_RESET_COMPLETE: removed QA Retail Group org and cascaded rows.');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
