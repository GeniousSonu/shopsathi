import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { hashSecret } from '../_shared/crypto.ts';
import { checkRateLimit, getClientIp, rateLimitResponse } from '../_shared/rateLimit.ts';
import { normalizeUsername } from '../_shared/auth.ts';

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 10;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`staff-login:${ip}`, 20, 5 * 60_000);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSeconds);
    }

    const { shopCode, username, pin } = await req.json();
    if (!shopCode || !username || !/^\d{6}$/.test(String(pin))) {
      return jsonResponse({ error: 'Shop code, username, and 6-digit PIN are required' }, 400);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const code = String(shopCode).trim().toUpperCase();
    const user = normalizeUsername(String(username));

    const { data: authRow } = await admin
      .from('staff_pin_auth')
      .select('*')
      .eq('shop_code', code)
      .eq('username', user)
      .maybeSingle();

    if (!authRow) {
      return jsonResponse({ error: 'Invalid shop code, username, or PIN' }, 401);
    }

    if (authRow.locked_until && new Date(authRow.locked_until).getTime() > Date.now()) {
      return jsonResponse(
        {
          error: 'Account locked for 10 minutes due to failed attempts',
          lockedUntil: authRow.locked_until,
        },
        423,
      );
    }

    const candidateHash = await hashSecret(String(pin), authRow.pin_salt);
    if (candidateHash !== authRow.pin_hash) {
      const nextAttempts = authRow.failed_attempts + 1;
      const lockedUntil =
        nextAttempts >= MAX_ATTEMPTS
          ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString()
          : null;

      await admin
        .from('staff_pin_auth')
        .update({
          failed_attempts: nextAttempts >= MAX_ATTEMPTS ? 0 : nextAttempts,
          locked_until: lockedUntil,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', authRow.user_id);

      return jsonResponse(
        {
          error: lockedUntil
            ? 'Too many wrong PIN attempts. Locked for 10 minutes.'
            : 'Invalid shop code, username, or PIN',
          attemptsRemaining: lockedUntil ? 0 : MAX_ATTEMPTS - nextAttempts,
        },
        lockedUntil ? 423 : 401,
      );
    }

    // Reset lockout on success
    await admin
      .from('staff_pin_auth')
      .update({ failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString() })
      .eq('user_id', authRow.user_id);

    const { data: membership } = await admin
      .from('memberships')
      .select('*')
      .eq('user_id', authRow.user_id)
      .eq('org_id', authRow.org_id)
      .maybeSingle();

    if (!membership || !membership.active) {
      return jsonResponse({ error: 'Staff account is disabled' }, 403);
    }

    const [{ data: profile }, { data: org }, { data: businesses }] = await Promise.all([
      admin.from('profiles').select('*').eq('user_id', authRow.user_id).maybeSingle(),
      admin.from('organizations').select('*').eq('id', authRow.org_id).maybeSingle(),
      admin.from('businesses').select('*').eq('org_id', authRow.org_id).order('created_at'),
    ]);

    return jsonResponse({
      userId: authRow.user_id,
      orgId: authRow.org_id,
      membership,
      profile,
      organization: org,
      businesses: businesses ?? [],
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
