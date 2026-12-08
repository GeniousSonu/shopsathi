import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://lbjmacztqjsubvqxkont.supabase.co';
const anonKey =
  process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_hidfJeQhgNktnuX3HFdASg_AtksZD1X';
const pagesUrl = process.env.PUBLIC_URL || 'https://tillivo.pages.dev';

async function main() {
  // 1. Verify Pages URL is live
  const pageRes = await fetch(pagesUrl);
  if (!pageRes.ok) {
    throw new Error(`Pages URL returned ${pageRes.status}`);
  }

  const username = `smoke_${Math.random().toString(36).slice(2, 10)}`;
  const password = `Pass_${Math.random().toString(36).slice(2, 10)}`;
  const email = `${username}@shop.local`;

  // 2. Sign up via Edge Function
  const signupRes = await fetch(`${supabaseUrl}/functions/v1/owner-signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey },
    body: JSON.stringify({
      shopName: 'Smoke Shop',
      username,
      password,
      language: 'en',
    }),
  });
  const signupJson = await signupRes.json();
  if (!signupRes.ok || !signupJson.userId) {
    throw new Error(`Signup failed: ${signupRes.status} ${JSON.stringify(signupJson)}`);
  }

  // 3. Fresh-context login (new Supabase client instance with no cached session)
  const freshClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: loginData, error: loginErr } = await freshClient.auth.signInWithPassword({
    email,
    password,
  });
  if (loginErr || !loginData.user) {
    throw new Error(`Fresh login failed: ${loginErr?.message}`);
  }

  // 4. Verify profile + businesses readable under authenticated session
  const { data: profile, error: profErr } = await freshClient
    .from('profiles')
    .select('user_id, org_id')
    .eq('user_id', loginData.user.id)
    .single();
  if (profErr || !profile) {
    throw new Error(`Profile read failed: ${profErr?.message}`);
  }

  // 5. Wrong password check
  const { error: badErr } = await freshClient.auth.signInWithPassword({
    email,
    password: 'wrong_password_123',
  });
  if (!badErr) {
    throw new Error('Expected wrong password to fail');
  }

  // 6. Optional cleanup if service role key is provided
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceKey) {
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await admin.from('organizations').delete().eq('id', signupJson.orgId);
    await admin.auth.admin.deleteUser(signupJson.userId);
  }

  console.log(
    JSON.stringify({
      ok: true,
      pagesStatus: pageRes.status,
      signupUserId: signupJson.userId,
      orgId: signupJson.orgId,
      freshLoginVerified: true,
      wrongPasswordRejected: true,
    }),
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

