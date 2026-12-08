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

if (!serviceKey) {
  console.error('Error: SUPABASE_SERVICE_ROLE_KEY is required (set in env or .env.local).');
  process.exit(1);
}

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

function getArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

async function resolveOrgId(orgOrCode) {
  if (/^[0-9a-f-]{36}$/i.test(orgOrCode)) return orgOrCode;
  const rows = await rest(
    `businesses?code=eq.${encodeURIComponent(orgOrCode.toUpperCase())}&select=org_id&limit=1`,
  );
  if (!rows?.length) throw new Error(`No shop found for code "${orgOrCode}"`);
  return rows[0].org_id;
}

async function cmdList() {
  const [orgs, biz, subs] = await Promise.all([
    rest('organizations?select=id,name,created_at&order=created_at.desc'),
    rest('businesses?select=org_id,code'),
    rest('subscriptions?select=org_id,plan,status,ends_at,updated_at'),
  ]);
  const codeByOrg = new Map(biz.map((b) => [b.org_id, b.code]));
  const subByOrg = new Map(subs.map((s) => [s.org_id, s]));
  const summary = orgs.map((o) => {
    const s = subByOrg.get(o.id);
    return {
      orgId: o.id,
      shopCode: codeByOrg.get(o.id) || '-',
      name: o.name,
      plan: s?.plan || 'none',
      status: s?.status || 'none',
      endsAt: s?.ends_at || null,
    };
  });
  console.table(summary);
}

async function cmdMakeAdmin(target) {
  if (!target) throw new Error('Usage: admin:make-admin <username|userId>');
  let userId = target;
  if (!/^[0-9a-f-]{36}$/i.test(target)) {
    const clean = target.trim().toLowerCase();
    const prof = await rest(
      `profiles?username=eq.${encodeURIComponent(clean)}&select=user_id&limit=1`,
    );
    if (!prof?.length) throw new Error(`No user found for username "${clean}"`);
    userId = prof[0].user_id;
  }
  await rest('platform_admins', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ user_id: userId, role: 'superadmin' }),
  });
  console.log(`Granted platform admin to user ${userId}`);
}

async function cmdGrant(orgOrCode) {
  if (!orgOrCode) throw new Error('Usage: admin:grant <orgId|shopCode> [--plan paid] [--days 365]');
  const orgId = await resolveOrgId(orgOrCode);
  const plan = getArg('--plan', 'paid');
  const days = Math.max(1, Number(getArg('--days', '365')));
  const now = new Date();
  const endsAt = new Date(now.getTime() + days * 86400_000).toISOString();

  await rest('subscriptions', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({
      org_id: orgId,
      plan,
      status: 'active',
      starts_at: now.toISOString(),
      ends_at: endsAt,
      source: 'manual',
      updated_at: now.toISOString(),
    }),
  });
  console.log(`Granted ${plan} (${days}d, until ${endsAt}) for org ${orgId}`);
}

async function cmdSuspend(orgOrCode) {
  if (!orgOrCode) throw new Error('Usage: admin:suspend <orgId|shopCode>');
  const orgId = await resolveOrgId(orgOrCode);
  await rest(`subscriptions?org_id=eq.${orgId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'suspended', updated_at: new Date().toISOString() }),
  });
  console.log(`Suspended org ${orgId}`);
}

const [, , cmd, arg] = process.argv;
try {
  if (cmd === 'list') await cmdList();
  else if (cmd === 'make-admin') await cmdMakeAdmin(arg);
  else if (cmd === 'grant') await cmdGrant(arg);
  else if (cmd === 'suspend') await cmdSuspend(arg);
  else {
    console.error(
      'Commands: list | make-admin <username|userId> | grant <orgId|shopCode> | suspend <orgId|shopCode>',
    );
    process.exit(1);
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
