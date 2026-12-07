import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { generateRecoveryCodes, sha256Hex } from '../_shared/crypto.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { shopName, ownerName, username, password, language = 'en' } = await req.json();

    if (!shopName || !ownerName || !username || !password || String(password).length < 8) {
      return jsonResponse({ error: 'Invalid sign-up fields' }, 400);
    }

    const cleanUsername = String(username)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '');
    if (cleanUsername.length < 3) {
      return jsonResponse({ error: 'Username must be at least 3 characters' }, 400);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const syntheticEmail = `${cleanUsername}@shop.local`;
    const { data: userData, error: userErr } = await admin.auth.admin.createUser({
      email: syntheticEmail,
      password: String(password),
      email_confirm: true,
    });
    if (userErr || !userData.user) {
      return jsonResponse({ error: userErr?.message ?? 'User creation failed' }, 400);
    }

    const userId = userData.user.id;
    const { data: org, error: orgErr } = await admin
      .from('organizations')
      .insert({ name: String(shopName).trim() })
      .select()
      .single();
    if (orgErr) return jsonResponse({ error: orgErr.message }, 500);

    const codePrefix = String(shopName)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 3)
      .padEnd(3, 'S');
    const shopCode = `${codePrefix}${Math.floor(10 + Math.random() * 90)}`;

    const { data: business, error: bizErr } = await admin
      .from('businesses')
      .insert({ org_id: org.id, name: String(shopName).trim(), type: 'general', code: shopCode })
      .select()
      .single();
    if (bizErr) return jsonResponse({ error: bizErr.message }, 500);

    await admin.from('profiles').insert({
      user_id: userId,
      org_id: org.id,
      display_name: String(ownerName).trim(),
      username: cleanUsername,
      language,
    });

    await admin.from('memberships').insert({
      user_id: userId,
      org_id: org.id,
      business_id: null,
      role: 'owner',
      permissions: {},
      max_discount_percent: 100,
    });

    const codes = generateRecoveryCodes(10);
    const hashedRows = await Promise.all(
      codes.map(async (c) => ({ user_id: userId, org_id: org.id, code_hash: await sha256Hex(c) })),
    );
    await admin.from('recovery_codes').insert(hashedRows);

    return jsonResponse({
      userId,
      orgId: org.id,
      businessId: business.id,
      shopCode,
      recoveryCodes: codes,
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
