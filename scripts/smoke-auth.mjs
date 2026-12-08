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

  // 3. Fresh-context login (no cached session)
  const loginRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey },
    body: JSON.stringify({ email, password }),
  });
  const loginJson = await loginRes.json();
  if (!loginRes.ok || !loginJson.access_token || !loginJson.user?.id) {
    throw new Error(`Fresh login failed: ${loginRes.status} ${JSON.stringify(loginJson)}`);
  }

  // 4. Verify profile & businesses readable under authenticated session
  const profRes = await fetch(
    `${supabaseUrl}/rest/v1/profiles?user_id=eq.${loginJson.user.id}&select=user_id,org_id`,
    {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${loginJson.access_token}`,
      },
    },
  );
  const profRows = await profRes.json();
  if (!profRes.ok || !Array.isArray(profRows) || profRows.length !== 1) {
    throw new Error(`Profile read failed: ${profRes.status} ${JSON.stringify(profRows)}`);
  }

  // 5. Wrong password check
  const badRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey },
    body: JSON.stringify({ email, password: 'wrong_password_123' }),
  });
  if (badRes.ok) {
    throw new Error('Expected wrong password to fail');
  }

  // 6. Optional cleanup if service role key is provided
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceKey) {
    await fetch(`${supabaseUrl}/rest/v1/organizations?id=eq.${signupJson.orgId}`, {
      method: 'DELETE',
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    });
    await fetch(`${supabaseUrl}/auth/v1/admin/users/${signupJson.userId}`, {
      method: 'DELETE',
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    });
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
