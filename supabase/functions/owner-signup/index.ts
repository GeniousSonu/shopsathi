import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { generateRecoveryCodes, sha256Hex } from '../_shared/crypto.ts';
import { checkRateLimit, getClientIp, rateLimitResponse } from '../_shared/rateLimit.ts';
import { normalizeUsername, toAuthEmail } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`owner-signup:${ip}`, 10, 10 * 60_000);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSeconds);
    }

    const {
      shopName,
      ownerName,
      username,
      password,
      language = 'en',
      idempotencyKey,
    } = await req.json();
    const resolvedOwnerName = String(ownerName || shopName || '').trim();

    if (!shopName || !resolvedOwnerName || !username || !password || String(password).length < 6) {
      return jsonResponse({ error: 'Invalid sign-up fields' }, 400);
    }

    const cleanUsername = normalizeUsername(String(username));
    if (cleanUsername.length < 3) {
      return jsonResponse({ error: 'Username must be 3 to 20 characters' }, 400);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const cleanIdemKey =
      typeof idempotencyKey === 'string' && idempotencyKey.trim().length >= 8
        ? idempotencyKey.trim().slice(0, 128)
        : null;
    if (cleanIdemKey) {
      const { data: existingIdem } = await admin
        .from('idempotency_keys')
        .select('response')
        .eq('key', cleanIdemKey)
        .eq('scope', 'owner_signup')
        .maybeSingle();
      if (existingIdem?.response) {
        return jsonResponse(existingIdem.response);
      }
    }

    const syntheticEmail = toAuthEmail(cleanUsername);
    const { data: userData, error: userErr } = await admin.auth.admin.createUser({
      email: syntheticEmail,
      password: String(password),
      email_confirm: true,
    });
    if (userErr || !userData.user) {
      const msg = userErr?.message ?? 'User creation failed';
      const isDuplicate = /already\s+(been\s+)?registered|already\s+exists/i.test(msg);
      return jsonResponse(
        {
          error: isDuplicate ? 'Username is already taken' : msg,
          ...(isDuplicate ? { code: 'username_taken' } : {}),
        },
        isDuplicate ? 409 : 400,
      );
    }

    const userId = userData.user.id;
    let orgId: string | null = null;
    const rollback = async () => {
      if (orgId) {
        await admin.from('organizations').delete().eq('id', orgId);
      }
      await admin.auth.admin.deleteUser(userId);
    };

    const { data: org, error: orgErr } = await admin
      .from('organizations')
      .insert({ name: String(shopName).trim() })
      .select()
      .single();
    if (orgErr || !org) {
      await rollback();
      return jsonResponse({ error: orgErr?.message ?? 'Organization creation failed' }, 500);
    }
    orgId = org.id;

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
    if (bizErr || !business) {
      await rollback();
      return jsonResponse({ error: bizErr?.message ?? 'Business creation failed' }, 500);
    }

    const { error: profileErr } = await admin.from('profiles').insert({
      user_id: userId,
      org_id: org.id,
      display_name: resolvedOwnerName,
      username: cleanUsername,
      language,
    });
    if (profileErr) {
      await rollback();
      return jsonResponse({ error: profileErr.message }, 500);
    }

    const { error: memErr } = await admin.from('memberships').insert({
      user_id: userId,
      org_id: org.id,
      business_id: null,
      role: 'owner',
      permissions: {},
      max_discount_percent: 100,
    });
    if (memErr) {
      await rollback();
      return jsonResponse({ error: memErr.message }, 500);
    }

    const codes = generateRecoveryCodes(10);
    const hashedRows = await Promise.all(
      codes.map(async (c) => ({ user_id: userId, org_id: org.id, code_hash: await sha256Hex(c) })),
    );
    const { error: rcErr } = await admin.from('recovery_codes').insert(hashedRows);
    if (rcErr) {
      await rollback();
      return jsonResponse({ error: rcErr.message }, 500);
    }

    const trialDays = Math.max(1, Number(Deno.env.get('DEFAULT_TRIAL_DAYS') ?? 30));
    const trialEndsAt = new Date(Date.now() + trialDays * 86400_000).toISOString();
    const { error: subErr } = await admin.from('subscriptions').insert({
      org_id: org.id,
      plan: 'trial',
      status: 'trial',
      starts_at: new Date().toISOString(),
      ends_at: trialEndsAt,
      source: 'manual',
    });
    if (subErr) {
      await rollback();
      return jsonResponse({ error: subErr.message }, 500);
    }

    const responsePayload = {
      userId,
      orgId: org.id,
      businessId: business.id,
      shopCode,
      recoveryCodes: codes,
    };
    if (cleanIdemKey) {
      await admin
        .from('idempotency_keys')
        .upsert(
          {
            key: cleanIdemKey,
            user_id: userId,
            scope: 'owner_signup',
            response: responsePayload,
          },
          { onConflict: 'key' },
        );
    }

    return jsonResponse(responsePayload);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
