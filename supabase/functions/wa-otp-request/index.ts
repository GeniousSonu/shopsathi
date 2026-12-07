import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { generateNumericOtp, hmacSha256Hex } from '../_shared/crypto.ts';

function normalizeIndianPhone(input: string): string | null {
  const digits = String(input).replace(/\D/g, '');
  const ten =
    digits.length === 12 && digits.startsWith('91')
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith('0')
        ? digits.slice(1)
        : digits;
  return /^[6-9]\d{9}$/.test(ten) ? `+91${ten}` : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'Unauthorized' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const hmacSecret = Deno.env.get('OTP_HMAC_SECRET') || serviceKey;

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: callerData } = await callerClient.auth.getUser();
    if (!callerData.user) return jsonResponse({ error: 'Unauthorized' }, 401);

    const { orgId, businessId, purpose, phone, lang = 'en' } = await req.json();
    if (!orgId || !['coin_redeem', 'customer_verify'].includes(String(purpose))) {
      return jsonResponse({ error: 'Invalid OTP request' }, 400);
    }

    const e164 = normalizeIndianPhone(phone);
    if (!e164) return jsonResponse({ error: 'Invalid Indian mobile number' }, 400);

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: member } = await admin
      .from('memberships')
      .select('id')
      .eq('user_id', callerData.user.id)
      .eq('org_id', orgId)
      .eq('active', true)
      .maybeSingle();
    if (!member) return jsonResponse({ error: 'Forbidden' }, 403);

    // Check gateway heartbeat (2 min) & org session connected
    const twoMinAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const [{ data: beats }, { data: session }, { data: biz }] = await Promise.all([
      admin.from('wa_gateway_heartbeat').select('gateway_id').gte('beat_at', twoMinAgo).limit(1),
      admin
        .from('wa_sessions')
        .select('status, kill_switch')
        .eq('scope', 'org')
        .eq('org_id', orgId)
        .maybeSingle(),
      businessId
        ? admin.from('businesses').select('name').eq('id', businessId).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    if (!beats?.length || !session || session.status !== 'connected' || session.kill_switch) {
      return jsonResponse({ sent: false, fallback: 'manager_pin', reason: 'gateway_unavailable' });
    }

    const phoneHash = await hmacSha256Hex(hmacSecret, e164);
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    const [{ count: phoneCount }, { count: orgCount }, { data: latestOtp }] = await Promise.all([
      admin
        .from('wa_otps')
        .select('id', { count: 'exact', head: true })
        .eq('phone_hash', phoneHash)
        .gte('created_at', hourAgo),
      admin
        .from('wa_otps')
        .select('id', { count: 'exact', head: true })
        .eq('org_id', orgId)
        .gte('created_at', hourAgo),
      admin
        .from('wa_otps')
        .select('id, created_at')
        .eq('purpose', purpose)
        .eq('phone_hash', phoneHash)
        .is('consumed_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if ((phoneCount ?? 0) >= 3 || (orgCount ?? 0) >= 10) {
      return jsonResponse({ error: 'Too many OTP requests. Try again later.' }, 429);
    }

    if (latestOtp && Date.now() - Date.parse(latestOtp.created_at) < 60_000) {
      const waitSeconds = Math.ceil(
        (60_000 - (Date.now() - Date.parse(latestOtp.created_at))) / 1000,
      );
      return jsonResponse(
        { error: 'Please wait before requesting another code', waitSeconds },
        429,
      );
    }

    // Invalidate previous unconsumed codes for this purpose + phone
    await admin
      .from('wa_otps')
      .update({ consumed_at: new Date().toISOString() })
      .eq('purpose', purpose)
      .eq('phone_hash', phoneHash)
      .is('consumed_at', null);

    const code = generateNumericOtp();
    const codeHash = await hmacSha256Hex(hmacSecret, `${purpose}:${phoneHash}:${code}`);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    await admin.from('wa_otps').insert({
      org_id: orgId,
      purpose,
      phone_hash: phoneHash,
      code_hash: codeHash,
      expires_at: expiresAt,
    });

    await admin.from('wa_outbox').insert({
      org_id: orgId,
      business_id: businessId ?? null,
      scope: 'org',
      to_phone: e164,
      kind: 'otp',
      priority: 0,
      template_key: 'otp',
      params: { brand: biz?.name ?? 'ShopSathi', code },
      lang: ['en', 'hi', 'bn', 'or'].includes(String(lang)) ? lang : 'en',
      dedupe_key: `otp-${purpose}-${phoneHash.slice(0, 12)}-${Date.now()}`,
    });

    return jsonResponse({ sent: true, expiresInSeconds: 300, resendCooldownSeconds: 60 });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
