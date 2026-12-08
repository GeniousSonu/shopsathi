import fs from 'node:fs';
import path from 'node:path';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

loadEnvLocal();

const supabaseUrl =
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  'https://lbjmacztqjsubvqxkont.supabase.co';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const projectRef = new URL(supabaseUrl).hostname.split('.')[0];

if (!serviceKey) {
  console.error('Error: SUPABASE_SERVICE_ROLE_KEY is required.');
  process.exit(1);
}

const confirmIdx = process.argv.indexOf('--confirm');
const confirmValue = confirmIdx !== -1 ? process.argv[confirmIdx + 1] : null;
const isDryRun = confirmValue !== projectRef;

async function rest(pathname, options = {}) {
  const res = await fetch(`${supabaseUrl}/rest/v1/${pathname}`, {
    ...options,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error(`Supabase REST ${res.status}: ${JSON.stringify(data)}`);
  }
  return data;
}

async function countRows(table) {
  const res = await fetch(`${supabaseUrl}/rest/v1/${table}?select=id`, {
    method: 'HEAD',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Prefer: 'count=exact',
    },
  });
  const range = res.headers.get('content-range') || '*/0';
  return Number(range.split('/')[1] || 0);
}

async function main() {
  const cfg = await rest('platform_config?id=eq.1&select=data_epoch,reset_local');
  const currentEpoch = cfg?.[0]?.data_epoch ?? 1;
  const orgCount = await countRows('organizations');
  const billCount = await countRows('bills');
  const productCount = await countRows('products');

  console.log(`Target project: ${projectRef}`);
  console.log(`Current data_epoch: ${currentEpoch}`);
  console.log(
    `Counts -> organizations: ${orgCount}, products: ${productCount}, bills: ${billCount}`,
  );

  if (isDryRun) {
    console.log('\n[DRY RUN] No data was modified.');
    console.log(`To wipe test data and bump data_epoch to ${currentEpoch + 1}, re-run with:`);
    console.log(`  pnpm admin:reset-data --confirm ${projectRef}`);
    process.exit(0);
  }

  // Delete product-images bucket objects before wiping orgs (counts only)
  const imgs = await rest('product_images?select=path,thumb_path');
  const paths = imgs.flatMap((i) => [i.path, i.thumb_path]).filter(Boolean);
  let removedObjects = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100);
    const delRes = await fetch(`${supabaseUrl}/storage/v1/object/product-images`, {
      method: 'DELETE',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prefixes: chunk }),
    });
    if (delRes.ok) removedObjects += chunk.length;
  }

  // Delete all organizations (cascades to businesses, products, bills, subscriptions, storage_usage, etc.)
  await rest('organizations?id=not.is.null', { method: 'DELETE' });
  console.log(`Removed ${removedObjects} storage objects.`);

  // Bump data_epoch and mark reset_local=true so stale devices wipe IndexedDB on next connect
  const nextEpoch = currentEpoch + 1;
  await rest('platform_config?id=eq.1', {
    method: 'PATCH',
    body: JSON.stringify({
      data_epoch: nextEpoch,
      reset_local: true,
      updated_at: new Date().toISOString(),
    }),
  });

  console.log(
    `Wiped organizations/shop data and bumped data_epoch -> ${nextEpoch} (reset_local=true).`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
