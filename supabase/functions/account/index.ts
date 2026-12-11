// Account security: email verification codes, password reset by email, email login,
// password change, and new-device sign-in alerts. Codes are stored only as HMAC hashes.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { constantTimeEqual, generateNumericOtp, hmacSha256Hex } from '../_shared/crypto.ts';
import { checkRateLimit, getClientIp, rateLimitResponse } from '../_shared/rateLimit.ts';
import { normalizeUsername, toAuthEmail } from '../_shared/auth.ts';
import {
  EmailNotConfiguredError,
  isEmailConfigured,
  isValidEmail,
  normalizeEmail,
  renderCodeEmail,
  renderNewDeviceEmail,
  sendEmail,
  toLang,
  type CodePurpose,
  type EmailLang,
} from '../_shared/email.ts';

const CODE_TTL_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60_000;
const MAX_CODES_PER_HOUR = 5;
const MIN_PASSWORD = 6;
const ALERT_WINDOW_MS = 15 * 60_000;

interface ProfileRow {
  user_id: string;
  username: string;
  email: string | null;
  email_verified_at: string | null;
  language: string;
}

const PROFILE_COLS = 'user_id, username, email, email_verified_at, language';

function fail(code: string, status = 400, extra: Record<string, unknown> = {}): Response {
  return jsonResponse({ error: code, code, ...extra }, status);
}

const env = (k: string) => Deno.env.get(k) ?? '';

function hmacSecret(): string {
  return env('OTP_HMAC_SECRET') || env('SUPABASE_SERVICE_ROLE_KEY');
}

async function getCaller(admin: SupabaseClient, req: Request) {
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) return null;
  const { data, error } = await admin.auth.getUser(jwt);
  return error || !data.user ? null : { id: data.user.id, jwt };
}

async function isActiveOwner(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await admin
    .from('memberships')
    .select('role')
    .eq('user_id', userId)
    .eq('role', 'owner')
    .eq('active', true)
    .limit(1)
    .maybeSingle();
  return Boolean(data);
}

/** Owner account by username or verified email. Staff reset their PIN through the owner. */
async function findOwner(admin: SupabaseClient, identifier: unknown): Promise<ProfileRow | null> {
  const raw = String(identifier ?? '').trim();
  let rows: ProfileRow[] = [];
  if (raw.includes('@')) {
    const email = normalizeEmail(raw);
    if (!isValidEmail(email)) return null;
    const { data } = await admin
      .from('profiles')
      .select(PROFILE_COLS)
      .eq('email', email)
      .not('email_verified_at', 'is', null)
      .limit(1);
    rows = (data ?? []) as ProfileRow[];
  } else {
    const username = normalizeUsername(raw);
    if (username.length < 3) return null;
    const { data } = await admin
      .from('profiles')
      .select(PROFILE_COLS)
      .eq('username', username)
      .limit(10);
    rows = (data ?? []) as ProfileRow[];
  }
  for (const row of rows) {
    if (await isActiveOwner(admin, row.user_id)) return row;
  }
  return null;
}

async function issueCode(
  admin: SupabaseClient,
  userId: string,
  purpose: CodePurpose,
  email: string,
  lang: EmailLang,
): Promise<Response | null> {
  const { data: last } = await admin
    .from('email_otps')
    .select('created_at')
    .eq('user_id', userId)
    .eq('purpose', purpose)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const sinceLast = last ? Date.now() - Date.parse(last.created_at) : Infinity;
  if (sinceLast < RESEND_COOLDOWN_MS) {
    return fail('cooldown', 429, {
      retryAfterSeconds: Math.ceil((RESEND_COOLDOWN_MS - sinceLast) / 1000),
    });
  }

  const { count } = await admin
    .from('email_otps')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('purpose', purpose)
    .gte('created_at', new Date(Date.now() - 3600_000).toISOString());
  if ((count ?? 0) >= MAX_CODES_PER_HOUR) {
    return fail('rate_limited', 429, { retryAfterSeconds: 3600 });
  }

  const code = generateNumericOtp();
  const codeHash = await hmacSha256Hex(hmacSecret(), `${purpose}:${userId}:${email}:${code}`);
  const { data: row, error } = await admin
    .from('email_otps')
    .insert({
      user_id: userId,
      purpose,
      email,
      code_hash: codeHash,
      expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
    })
    .select('id')
    .single();
  if (error || !row) return fail('server_error', 500);

  try {
    await sendEmail({ to: email, ...renderCodeEmail(lang, purpose, code) });
  } catch (err) {
    // Free the cooldown slot so the user can retry right away.
    await admin.from('email_otps').delete().eq('id', row.id);
    if (err instanceof EmailNotConfiguredError) return fail('email_not_configured', 503);
    console.error('account: email send failed', err instanceof Error ? err.message : 'unknown');
    return fail('email_send_failed', 502);
  }
  return null;
}

type ConsumeResult = { ok: true; email: string } | { ok: false; res: Response };

async function consumeCode(
  admin: SupabaseClient,
  userId: string,
  purpose: CodePurpose,
  code: string,
): Promise<ConsumeResult> {
  if (!/^\d{6}$/.test(code)) return { ok: false, res: fail('code_invalid') };
  const { data: row } = await admin
    .from('email_otps')
    .select('id, email, code_hash, attempts, expires_at')
    .eq('user_id', userId)
    .eq('purpose', purpose)
    .is('consumed_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!row || Date.now() > Date.parse(row.expires_at)) {
    return { ok: false, res: fail('code_expired') };
  }
  if (row.attempts >= MAX_ATTEMPTS) return { ok: false, res: fail('too_many_attempts', 429) };

  const candidate = await hmacSha256Hex(hmacSecret(), `${purpose}:${userId}:${row.email}:${code}`);
  if (!constantTimeEqual(row.code_hash, candidate)) {
    await admin
      .from('email_otps')
      .update({ attempts: row.attempts + 1 })
      .eq('id', row.id);
    const attemptsLeft = Math.max(0, MAX_ATTEMPTS - row.attempts - 1);
    return {
      ok: false,
      res:
        attemptsLeft === 0
          ? fail('too_many_attempts', 429)
          : fail('code_invalid', 400, { attemptsLeft }),
    };
  }

  // Single use, race-safe
  const { data: consumed } = await admin
    .from('email_otps')
    .update({ consumed_at: new Date().toISOString() })
    .eq('id', row.id)
    .is('consumed_at', null)
    .select('id')
    .maybeSingle();
  if (!consumed) return { ok: false, res: fail('code_expired') };
  return { ok: true, email: row.email };
}

/** Checks a password without keeping the extra session it creates. */
async function passwordMatches(username: string, password: string): Promise<boolean> {
  const probe = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await probe.auth.signInWithPassword({
    email: toAuthEmail(username),
    password,
  });
  if (error || !data.session) return false;
  await probe.auth.signOut({ scope: 'local' }).catch(() => undefined);
  return true;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action ?? '');
    const ip = getClientIp(req);

    switch (action) {
      case 'send_email_code': {
        const caller = await getCaller(admin, req);
        if (!caller) return fail('unauthorized', 401);
        if (!isEmailConfigured()) return fail('email_not_configured', 503);
        const email = normalizeEmail(body.email);
        if (!isValidEmail(email)) return fail('email_invalid');

        const { data: taken } = await admin
          .from('profiles')
          .select('user_id')
          .eq('email', email)
          .not('email_verified_at', 'is', null)
          .neq('user_id', caller.id)
          .limit(1)
          .maybeSingle();
        if (taken) return fail('email_in_use', 409);

        const { data: me } = await admin
          .from('profiles')
          .select(PROFILE_COLS)
          .eq('user_id', caller.id)
          .maybeSingle();
        if (!me) return fail('profile_missing', 404);
        if (me.email === email && me.email_verified_at) {
          return jsonResponse({ ok: true, alreadyVerified: true });
        }

        const err = await issueCode(
          admin,
          caller.id,
          'verify_email',
          email,
          toLang(body.lang ?? me.language),
        );
        return err ?? jsonResponse({ ok: true, cooldownSeconds: RESEND_COOLDOWN_MS / 1000 });
      }

      case 'verify_email_code': {
        const caller = await getCaller(admin, req);
        if (!caller) return fail('unauthorized', 401);
        const result = await consumeCode(admin, caller.id, 'verify_email', String(body.code ?? ''));
        if (!result.ok) return result.res;
        const verifiedAt = new Date().toISOString();
        const { error } = await admin
          .from('profiles')
          .update({ email: result.email, email_verified_at: verifiedAt, updated_at: verifiedAt })
          .eq('user_id', caller.id);
        if (error)
          return error.code === '23505' ? fail('email_in_use', 409) : fail('server_error', 500);
        return jsonResponse({ ok: true, email: result.email, emailVerifiedAt: verifiedAt });
      }

      case 'request_password_reset': {
        const rl = checkRateLimit(`account-reset:${ip}`, 5, 15 * 60_000);
        if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);
        if (!isEmailConfigured()) return fail('email_not_configured', 503);
        const owner = await findOwner(admin, body.identifier);
        if (owner?.email && owner.email_verified_at) {
          // Cooldown/limit/send errors are swallowed: the response must not reveal whether an account exists.
          await issueCode(
            admin,
            owner.user_id,
            'reset_password',
            owner.email,
            toLang(body.lang ?? owner.language),
          );
        }
        return jsonResponse({ ok: true });
      }

      case 'reset_password': {
        const rl = checkRateLimit(`account-reset-confirm:${ip}`, 10, 15 * 60_000);
        if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);
        const newPassword = String(body.newPassword ?? '');
        if (newPassword.length < MIN_PASSWORD) return fail('password_short');
        const owner = await findOwner(admin, body.identifier);
        if (!owner) return fail('code_invalid');
        const result = await consumeCode(
          admin,
          owner.user_id,
          'reset_password',
          String(body.code ?? ''),
        );
        if (!result.ok) return result.res;
        const { error } = await admin.auth.admin.updateUserById(owner.user_id, {
          password: newPassword,
        });
        if (error) return fail('server_error', 500);
        // A reset means the old password may be known to someone else: end every session.
        await admin.rpc('admin_end_user_sessions', {
          p_user_id: owner.user_id,
          p_keep_device_id: null,
        });
        return jsonResponse({ ok: true, username: owner.username });
      }

      case 'resolve_login': {
        const rl = checkRateLimit(`account-login:${ip}`, 10, 5 * 60_000);
        if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);
        const email = normalizeEmail(body.email);
        const owner = isValidEmail(email) ? await findOwner(admin, email) : null;
        if (!owner || !(await passwordMatches(owner.username, String(body.password ?? '')))) {
          return fail('invalid_credentials', 401);
        }
        return jsonResponse({ ok: true, username: owner.username });
      }

      case 'change_password': {
        const caller = await getCaller(admin, req);
        if (!caller) return fail('unauthorized', 401);
        const rl = checkRateLimit(`account-change:${caller.id}`, 5, 15 * 60_000);
        if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);
        const newPassword = String(body.newPassword ?? '');
        if (newPassword.length < MIN_PASSWORD) return fail('password_short');
        if (!(await isActiveOwner(admin, caller.id))) return fail('forbidden', 403);
        const { data: me } = await admin
          .from('profiles')
          .select('username')
          .eq('user_id', caller.id)
          .maybeSingle();
        if (!me || !(await passwordMatches(me.username, String(body.currentPassword ?? '')))) {
          return fail('wrong_password', 400);
        }
        const { error } = await admin.auth.admin.updateUserById(caller.id, {
          password: newPassword,
        });
        if (error) return fail('server_error', 500);
        let signedOut = 0;
        if (body.signOutOthers) {
          const keep = String(body.currentDeviceId ?? '') || null;
          const { data } = await admin.rpc('admin_end_user_sessions', {
            p_user_id: caller.id,
            p_keep_device_id: keep,
          });
          signedOut = Number(data ?? 0);
          await admin.auth.admin.signOut(caller.jwt, 'others').catch(() => undefined);
        }
        return jsonResponse({ ok: true, signedOut });
      }

      case 'new_device_alert': {
        const caller = await getCaller(admin, req);
        if (!caller) return fail('unauthorized', 401);
        const { data: ds } = await admin
          .from('device_sessions')
          .select('id, device_label, created_at, alerted_at')
          .eq('id', String(body.deviceSessionId ?? ''))
          .eq('user_id', caller.id)
          .maybeSingle();
        if (!ds || ds.alerted_at || Date.now() - Date.parse(ds.created_at) > ALERT_WINDOW_MS) {
          return jsonResponse({ ok: true, sent: false });
        }
        // Claim first so concurrent tabs never send twice
        const { data: claimed } = await admin
          .from('device_sessions')
          .update({ alerted_at: new Date().toISOString() })
          .eq('id', ds.id)
          .is('alerted_at', null)
          .select('id')
          .maybeSingle();
        if (!claimed) return jsonResponse({ ok: true, sent: false });

        const [{ count: priorDevices }, { data: me }] = await Promise.all([
          admin
            .from('device_sessions')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', caller.id)
            .neq('id', ds.id),
          admin.from('profiles').select(PROFILE_COLS).eq('user_id', caller.id).maybeSingle(),
        ]);
        // First device ever (sign-up) is not "new"; unverified emails get nothing.
        if (!priorDevices || !me?.email || !me.email_verified_at || !isEmailConfigured()) {
          return jsonResponse({ ok: true, sent: false });
        }
        const lang = toLang(body.lang ?? me.language);
        const when = new Date(ds.created_at).toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          dateStyle: 'medium',
          timeStyle: 'short',
        });
        await sendEmail({
          to: me.email,
          ...renderNewDeviceEmail(lang, ds.device_label, when),
        }).catch((err) =>
          console.error(
            'account: alert send failed',
            err instanceof Error ? err.message : 'unknown',
          ),
        );
        return jsonResponse({ ok: true, sent: true });
      }

      default:
        return fail('unsupported_action');
    }
  } catch (err) {
    console.error('account: unexpected', err instanceof Error ? err.message : 'unknown');
    return fail('server_error', 500);
  }
});
