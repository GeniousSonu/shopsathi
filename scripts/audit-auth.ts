import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const fixMode = process.argv.includes('--fix');

if (!url || !serviceKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const { data: usersPage, error: listErr } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (listErr) throw listErr;

  const users = usersPage.users ?? [];
  const unconfirmed = users.filter((u) => !u.email_confirmed_at);

  const { data: profiles } = await admin.from('profiles').select('user_id');
  const profileSet = new Set((profiles ?? []).map((p) => p.user_id));
  const usersWithoutProfile = users.filter((u) => !profileSet.has(u.id));

  const { data: orgs } = await admin.from('organizations').select('id');
  const { data: memberships } = await admin.from('memberships').select('org_id');
  const memberOrgSet = new Set((memberships ?? []).map((m) => m.org_id));
  const ghostOrgs = (orgs ?? []).filter((o) => !memberOrgSet.has(o.id));

  console.log(
    JSON.stringify({
      mode: fixMode ? 'fix' : 'audit',
      totalUsers: users.length,
      unconfirmedUsers: unconfirmed.length,
      usersWithoutProfile: usersWithoutProfile.length,
      ghostOrgs: ghostOrgs.length,
    }),
  );

  if (!fixMode) return;

  let confirmedCount = 0;
  for (const u of unconfirmed) {
    const { error } = await admin.auth.admin.updateUserById(u.id, { email_confirm: true });
    if (!error) confirmedCount += 1;
  }

  let deletedEmptyGhostOrgs = 0;
  for (const org of ghostOrgs) {
    const [{ count: billsCount }, { count: prodCount }, { count: custCount }] = await Promise.all([
      admin.from('bills').select('id', { count: 'exact', head: true }).eq('org_id', org.id),
      admin.from('products').select('id', { count: 'exact', head: true }).eq('org_id', org.id),
      admin.from('customers').select('id', { count: 'exact', head: true }).eq('org_id', org.id),
    ]);
    if ((billsCount ?? 0) === 0 && (prodCount ?? 0) === 0 && (custCount ?? 0) === 0) {
      const { error } = await admin.from('organizations').delete().eq('id', org.id);
      if (!error) deletedEmptyGhostOrgs += 1;
    }
  }

  console.log(JSON.stringify({ confirmedCount, deletedEmptyGhostOrgs }));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

