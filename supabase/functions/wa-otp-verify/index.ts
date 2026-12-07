import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { constantTimeEqual, hmacSha256Hex } from '../_shared/crypto.ts';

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

    const { orgId, purpose, phone, code, customerId, billDraftId } = await req.json();
    if (
      !orgId ||
      !['coin_redeem', 'customer_verify'].includes(String(purpose)) ||
      !/^\d{6}$/.test(String(code))
    ) {
      return jsonResponse({ error: 'Invalid verification payload' }, 400);
    }

    const e164 = normalizeIndianPhone(phone);
    if (!e164) return jsonResponse({ error: 'Invalid phone number' }, 400);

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

    const phoneHash = await hmacSha256Hex(hmacSecret, e164);
    const { data: otpRow } = await admin
      .from('wa_otps')
      .select('*')
      .eq('org_id', orgId)
      .eq('purpose', purpose)
      .eq('phone_hash', phoneHash)
      .is('consumed_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!otpRow) return jsonResponse({ verified: false, reason: 'invalid' }, 400);
    if (otpRow.attempts >= 3) return jsonResponse({ verified: false, reason: 'locked' }, 423);
    if (Date.now() > Date.parse(otpRow.expires_at)) {
      return jsonResponse({ verified: false, reason: 'expired' }, 400);
    }

    const candidateHash = await hmacSha256Hex(hmacSecret, `${purpose}:${phoneHash}:${code}`);
    if (!constantTimeEqual(otpRow.code_hash, candidateHash)) {
      const nextAttempts = otpRow.attempts + 1;
      await admin.from('wa_otps').update({ attempts: nextAttempts }).eq('id', otpRow.id);
      return jsonResponse(
        { verified: false, reason: nextAttempts >= 3 ? 'locked' : 'invalid' },
        nextAttempts >= 3 ? 423 : 400,
      );
    }

    const nowIso = new Date().toISOString();
    await admin.from('wa_otps').update({ consumed_at: nowIso }).eq('id', otpRow.id);

    if (purpose === 'customer_verify' && customerId) {
      await admin
        .from('customers')
        .update({ verified_at: nowIso, updated_at: nowIso })
        .eq('id', customerId)
        .eq('org_id', orgId);
    }

    const exp = Date.now() + 10 * 60 * 1000;
    const tokenPayload = `${orgId}:${phoneHash.slice(0, 16)}:${billDraftId ?? ''}:${exp}`;
    const sig = await hmacSha256Hex(hmacSecret, tokenPayload);
    return jsonResponse({
      verified: true,
      redemptionToken: `${tokenPayload}:${sig.slice(0, 24)}`,
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
