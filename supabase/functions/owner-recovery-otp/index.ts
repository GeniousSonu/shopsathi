import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { constantTimeEqual, generateNumericOtp, hmacSha256Hex } from '../_shared/crypto.ts';
import { normalizeUsername } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const hmacSecret = Deno.env.get('OTP_HMAC_SECRET') || serviceKey;
    const platformEnabled = Deno.env.get('WA_PLATFORM_SESSION_ENABLED') === 'true';

    const { action, username, code, newPassword, lang = 'en' } = await req.json();
    const cleanUser = normalizeUsername(String(username ?? ''));
    if (!cleanUser) {
      return jsonResponse({
        ok: true,
        message: 'If an eligible account exists, a code has been sent.',
      });
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: profile } = await admin
      .from('profiles')
      .select('user_id, org_id')
      .eq('username', cleanUser)
      .limit(1)
      .maybeSingle();

    if (!profile) {
      return action === 'reset'
        ? jsonResponse({ error: 'Invalid or expired verification code' }, 400)
        : jsonResponse({
            ok: true,
            message: 'If an eligible account exists, a code has been sent.',
          });
    }

    const [{ data: membership }, { data: biz }] = await Promise.all([
      admin
        .from('memberships')
        .select('role')
        .eq('user_id', profile.user_id)
        .eq('org_id', profile.org_id)
        .eq('active', true)
        .maybeSingle(),
      admin
        .from('businesses')
        .select('phone')
        .eq('org_id', profile.org_id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
    ]);

    if (membership?.role !== 'owner' || !biz?.phone) {
      return action === 'reset'
        ? jsonResponse({ error: 'Invalid or expired verification code' }, 400)
        : jsonResponse({
            ok: true,
            message: 'If an eligible account exists, a code has been sent.',
          });
    }

    const phoneHash = await hmacSha256Hex(hmacSecret, biz.phone);

    if (action === 'request') {
      if (!platformEnabled) {
        return jsonResponse({
          ok: true,
          message: 'If an eligible account exists, a code has been sent.',
        });
      }
      const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { count } = await admin
        .from('wa_otps')
        .select('id', { count: 'exact', head: true })
        .eq('purpose', 'owner_recovery')
        .eq('phone_hash', phoneHash)
        .gte('created_at', hourAgo);

      if ((count ?? 0) < 3) {
        const otp = generateNumericOtp();
        const codeHash = await hmacSha256Hex(hmacSecret, `owner_recovery:${phoneHash}:${otp}`);
        await admin.from('wa_otps').insert({
          org_id: profile.org_id,
          purpose: 'owner_recovery',
          phone_hash: phoneHash,
          code_hash: codeHash,
          expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        });
        await admin.from('wa_outbox').insert({
          org_id: profile.org_id,
          scope: 'platform',
          to_phone: biz.phone,
          kind: 'otp',
          priority: 0,
          template_key: 'otp',
          params: { brand: 'Tillivo', code: otp },
          lang: ['en', 'hi', 'bn', 'or'].includes(String(lang)) ? lang : 'en',
          dedupe_key: `otp-recovery-${phoneHash.slice(0, 12)}-${Date.now()}`,
        });
      }

      return jsonResponse({
        ok: true,
        message: 'If an eligible account exists, a code has been sent.',
      });
    }

    if (action === 'reset') {
      if (!/^\d{6}$/.test(String(code)) || String(newPassword ?? '').length < 8) {
        return jsonResponse({ error: 'Invalid verification code or password' }, 400);
      }
      const { data: otpRow } = await admin
        .from('wa_otps')
        .select('*')
        .eq('org_id', profile.org_id)
        .eq('purpose', 'owner_recovery')
        .eq('phone_hash', phoneHash)
        .is('consumed_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!otpRow || otpRow.attempts >= 3 || Date.now() > Date.parse(otpRow.expires_at)) {
        return jsonResponse({ error: 'Invalid or expired verification code' }, 400);
      }

      const candidateHash = await hmacSha256Hex(hmacSecret, `owner_recovery:${phoneHash}:${code}`);
      if (!constantTimeEqual(otpRow.code_hash, candidateHash)) {
        await admin
          .from('wa_otps')
          .update({ attempts: otpRow.attempts + 1 })
          .eq('id', otpRow.id);
        return jsonResponse({ error: 'Invalid or expired verification code' }, 400);
      }

      await admin
        .from('wa_otps')
        .update({ consumed_at: new Date().toISOString() })
        .eq('id', otpRow.id);
      const { error: pwErr } = await admin.auth.admin.updateUserById(profile.user_id, {
        password: String(newPassword),
      });
      if (pwErr) return jsonResponse({ error: 'Password update failed' }, 500);
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: 'Unsupported action' }, 400);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
