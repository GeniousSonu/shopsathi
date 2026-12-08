const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://lbjmacztqjsubvqxkont.supabase.co';
const anonKey =
  process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_hidfJeQhgNktnuX3HFdASg_AtksZD1X';

async function main() {
  const startedAt = Date.now();
  const username = `smokesync_${Math.random().toString(36).slice(2, 9)}`;
  const password = `SyncPass_${Math.random().toString(36).slice(2, 9)}`;
  const email = `${username}@shop.local`;

  const signupRes = await fetch(`${supabaseUrl}/functions/v1/owner-signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey },
    body: JSON.stringify({
      shopName: 'Smoke Sync Shop',
      username,
      password,
      language: 'en',
    }),
  });
  const signup = await signupRes.json();
  if (!signupRes.ok || !signup.orgId || !signup.businessId) {
    throw new Error(`Signup failed: ${signupRes.status} ${JSON.stringify(signup)}`);
  }

  const loginRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey },
    body: JSON.stringify({ email, password }),
  });
  const login = await loginRes.json();
  if (!loginRes.ok || !login.access_token) {
    throw new Error(`Login failed: ${loginRes.status} ${JSON.stringify(login)}`);
  }

  const headers = {
    'Content-Type': 'application/json',
    apikey: anonKey,
    Authorization: `Bearer ${login.access_token}`,
  };

  // Verify subscription & platform_config readable
  const [subRes, cfgRes] = await Promise.all([
    fetch(
      `${supabaseUrl}/rest/v1/subscriptions?org_id=eq.${signup.orgId}&select=plan,status,ends_at`,
      {
        headers,
      },
    ),
    fetch(`${supabaseUrl}/rest/v1/platform_config?id=eq.1&select=data_epoch,reset_local`, {
      headers,
    }),
  ]);
  const subs = await subRes.json();
  const cfgs = await cfgRes.json();
  if (!subRes.ok || !subs?.length || subs[0].status !== 'trial') {
    throw new Error(`Expected trial subscription, got: ${JSON.stringify(subs)}`);
  }
  if (!cfgRes.ok || !cfgs?.length) {
    throw new Error(`Expected platform_config, got: ${JSON.stringify(cfgs)}`);
  }

  // Push product + variant via sync_push RPC
  const now = new Date().toISOString();
  const productId = crypto.randomUUID();
  const variantId = crypto.randomUUID();

  const pushRes = await fetch(`${supabaseUrl}/rest/v1/rpc/sync_push`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      batch: [
        {
          id: productId,
          table: 'products',
          op: 'upsert',
          payload: {
            id: productId,
            org_id: signup.orgId,
            business_id: signup.businessId,
            category_id: null,
            name: 'Smoke Test Kurta',
            brand: 'TestBrand',
            quick_sell: true,
            active: true,
            created_at: now,
            updated_at: now,
          },
        },
        {
          id: variantId,
          table: 'variants',
          op: 'upsert',
          payload: {
            id: variantId,
            org_id: signup.orgId,
            business_id: signup.businessId,
            product_id: productId,
            barcode: `890${Math.floor(100000000 + Math.random() * 899999999)}`,
            attributes: { size: 'M', color: 'Blue' },
            mrp_paise: 99900,
            price_paise: 79900,
            min_price_paise: 60000,
            cost_paise: 45000,
            reorder_level: 5,
            active: true,
            created_at: now,
            updated_at: now,
          },
        },
      ],
    }),
  });
  const pushJson = await pushRes.json();
  const results = Array.isArray(pushJson) ? pushJson : pushJson?.results;
  if (!pushRes.ok || !Array.isArray(results) || results.some((r) => r.status !== 'ok')) {
    throw new Error(`sync_push failed: ${pushRes.status} ${JSON.stringify(pushJson)}`);
  }

  // Pull via sync_pull RPC and verify keyset sync_seq
  const pullRes = await fetch(`${supabaseUrl}/rest/v1/rpc/sync_pull`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ cursors: {}, page_limit: 50 }),
  });
  const pullJson = await pullRes.json();
  if (!pullRes.ok || !pullJson?.changes?.products?.some((p) => p.id === productId)) {
    throw new Error(
      `sync_pull missing pushed product: ${pullRes.status} ${JSON.stringify(pullJson)}`,
    );
  }
  if (!pullJson?.changes?.variants?.some((v) => v.id === variantId)) {
    throw new Error(`sync_pull missing pushed variant`);
  }

  const elapsedMs = Date.now() - startedAt;
  console.log(
    `smoke:sync PASS in ${elapsedMs}ms (org=${signup.orgId}, product=${productId}, variant=${variantId})`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
