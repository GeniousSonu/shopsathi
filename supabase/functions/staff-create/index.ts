import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { hashSecret, randomHex } from '../_shared/crypto.ts';
import { AUTH_EMAIL_DOMAIN, normalizeUsername } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'Unauthorized' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: callerData } = await callerClient.auth.getUser();
    if (!callerData.user) return jsonResponse({ error: 'Unauthorized' }, 401);

    const {
      orgId,
      businessId,
      shopCode,
      displayName,
      username,
      pin,
      role,
      permissions,
      maxDiscountPercent,
    } = await req.json();

    if (!orgId || !shopCode || !displayName || !username || !/^\d{6}$/.test(String(pin))) {
      return jsonResponse({ error: 'Invalid staff details (6-digit PIN required)' }, 400);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: ownerCheck } = await admin
      .from('memberships')
      .select('id')
      .eq('user_id', callerData.user.id)
      .eq('org_id', orgId)
      .eq('role', 'owner')
      .eq('active', true)
      .maybeSingle();
    if (!ownerCheck) return jsonResponse({ error: 'Forbidden: owner only' }, 403);

    const { data: subRow } = await admin
      .from('subscriptions')
      .select('status, ends_at')
      .eq('org_id', orgId)
      .maybeSingle();
    if (subRow) {
      const expired =
        subRow.status === 'suspended' ||
        subRow.status === 'expired' ||
        (subRow.ends_at && Date.now() > Date.parse(subRow.ends_at) + 7 * 86400_000);
      if (expired) {
        return jsonResponse(
          { error: 'Plan ended. Contact support to activate.', code: 'plan_expired' },
          403,
        );
      }
    }

    const cleanUsername = normalizeUsername(String(username));
    if (cleanUsername.length < 3) {
      return jsonResponse({ error: 'Username must be 3 to 20 characters' }, 400);
    }
    const syntheticEmail = `${String(shopCode).trim().toLowerCase()}.${cleanUsername}@${AUTH_EMAIL_DOMAIN}`;
    const internalPassword = randomHex(24);

    const { data: userData, error: userErr } = await admin.auth.admin.createUser({
      email: syntheticEmail,
      password: internalPassword,
      email_confirm: true,
    });
    if (userErr || !userData.user) {
      return jsonResponse({ error: userErr?.message ?? 'Staff creation failed' }, 400);
    }

    const staffId = userData.user.id;
    const rollbackStaff = async () => {
      await admin.from('staff_pin_auth').delete().eq('user_id', staffId);
      await admin.from('memberships').delete().eq('user_id', staffId);
      await admin.from('profiles').delete().eq('user_id', staffId);
      await admin.auth.admin.deleteUser(staffId);
    };

    const salt = randomHex(16);
    const pinHash = await hashSecret(String(pin), salt);

    const { error: pErr } = await admin.from('profiles').insert({
      user_id: staffId,
      org_id: orgId,
      display_name: String(displayName).trim(),
      username: cleanUsername,
    });
    if (pErr) {
      await rollbackStaff();
      return jsonResponse({ error: pErr.message }, 500);
    }

    const { error: mErr } = await admin.from('memberships').insert({
      user_id: staffId,
      org_id: orgId,
      business_id: businessId ?? null,
      role: role === 'manager' ? 'manager' : 'cashier',
      permissions: permissions ?? {},
      max_discount_percent: Number(maxDiscountPercent ?? 10),
    });
    if (mErr) {
      await rollbackStaff();
      return jsonResponse({ error: mErr.message }, 500);
    }

    const { error: sErr } = await admin.from('staff_pin_auth').insert({
      user_id: staffId,
      org_id: orgId,
      shop_code: String(shopCode).toUpperCase(),
      username: cleanUsername,
      pin_salt: salt,
      pin_hash: pinHash,
    });
    if (sErr) {
      await rollbackStaff();
      return jsonResponse({ error: sErr.message }, 500);
    }

    return jsonResponse({ userId: staffId, username: cleanUsername });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
