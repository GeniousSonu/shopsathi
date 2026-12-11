import { normalizeEmail, normalizeUsername, type SupportedLanguage } from '@tillivo/shared';
import { metaDb, type LocalSession } from '../../lib/db';
import { getOrCreateDeviceId, isSupabaseConfigured, supabase } from '../../lib/supabase';
import { freshSecret } from '../../lib/crypto';

export interface AccountProfile {
  userId: string;
  orgId: string;
  displayName: string;
  username: string;
  language: SupportedLanguage;
  email: string | null;
  emailVerifiedAt: string | null;
  phone: string | null;
  avatarUrl: string | null;
  createdAt: string | null;
}

export interface DeviceSession {
  id: string;
  userId: string;
  deviceId: string;
  label: string;
  role: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isMine: boolean;
  isCurrent: boolean;
  personName: string;
  personAvatarUrl: string | null;
}

/** Error whose message is an i18n key (shown via useAction / t()). */
export class AccountError extends Error {
  constructor(
    key: string,
    public retryAfterSeconds?: number,
    public attemptsLeft?: number,
  ) {
    super(key);
  }
}

// Server error codes that have their own message under account.errors.*
const KNOWN_CODES = new Set([
  'unauthorized',
  'email_not_configured',
  'email_invalid',
  'email_in_use',
  'email_send_failed',
  'cooldown',
  'rate_limited',
  'code_invalid',
  'code_expired',
  'too_many_attempts',
  'password_short',
  'wrong_password',
  'invalid_credentials',
  'forbidden',
]);

const PROFILE_CACHE_PREFIX = 'tillivo.profile.';
/** sessionStorage key: email typed at sign-up, pre-filled on the verify step. */
export const PENDING_EMAIL_KEY = 'tillivo:pending_email';

function requireClient() {
  if (!isSupabaseConfigured || !supabase) throw new AccountError('account.errors.server_error');
  if (!navigator.onLine) throw new AccountError('account.errors.offline');
  return supabase;
}

async function invokeAccount<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const client = requireClient();
  const { data, error } = await client.functions.invoke('account', {
    body: { action, ...payload },
  });
  if (!error) return data as T;
  const ctx = (error as { context?: Response }).context;
  const body: { code?: string; retryAfterSeconds?: number; attemptsLeft?: number } =
    ctx && typeof ctx.json === 'function'
      ? await ctx
          .clone()
          .json()
          .catch(() => ({}))
      : {};
  const code = body.code && KNOWN_CODES.has(body.code) ? body.code : 'server_error';
  throw new AccountError(`account.errors.${code}`, body.retryAfterSeconds, body.attemptsLeft);
}

function toProfile(row: Record<string, unknown>): AccountProfile {
  return {
    userId: String(row.user_id),
    orgId: String(row.org_id),
    displayName: String(row.display_name ?? ''),
    username: String(row.username ?? ''),
    language: (row.language as SupportedLanguage) ?? 'en',
    email: (row.email as string | null) ?? null,
    emailVerifiedAt: (row.email_verified_at as string | null) ?? null,
    phone: (row.phone as string | null) ?? null,
    avatarUrl: (row.avatar_url as string | null) ?? null,
    createdAt: (row.created_at as string | null) ?? null,
  };
}

function mapRpcError(error: { code?: string; message?: string }): AccountError {
  const msg = error.message ?? '';
  if (/profiles_phone_check/.test(msg)) return new AccountError('account.errors.phone_invalid');
  if (/profiles_avatar_url_check/.test(msg))
    return new AccountError('account.errors.avatar_invalid');
  if (/profiles_display_name_check/.test(msg))
    return new AccountError('account.errors.name_invalid');
  return new AccountError('account.errors.server_error');
}

function cacheProfile(profile: AccountProfile): void {
  try {
    localStorage.setItem(PROFILE_CACHE_PREFIX + profile.userId, JSON.stringify(profile));
  } catch {
    // Storage full or blocked: the profile is still shown from memory.
  }
}

/** Keeps the offline login cache and current session in step with the server profile. */
async function syncLocalIdentity(profile: AccountProfile): Promise<void> {
  const session = await metaDb.sessions.get('current');
  if (session?.userId === profile.userId && session.displayName !== profile.displayName) {
    await metaDb.sessions.update('current', { displayName: profile.displayName });
  }
  const account = await metaDb.authAccounts.get(profile.userId);
  if (
    account &&
    (account.displayName !== profile.displayName || account.language !== profile.language)
  ) {
    await metaDb.authAccounts.update(profile.userId, {
      displayName: profile.displayName,
      language: profile.language,
    });
  }
}

async function rememberProfile(profile: AccountProfile): Promise<AccountProfile> {
  cacheProfile(profile);
  await syncLocalIdentity(profile);
  return profile;
}

export const accountRepo = {
  getPendingEmail(): string {
    try {
      return sessionStorage.getItem(PENDING_EMAIL_KEY) ?? '';
    } catch {
      return '';
    }
  },

  setPendingEmail(email: string | null): void {
    try {
      if (email) sessionStorage.setItem(PENDING_EMAIL_KEY, normalizeEmail(email));
      else sessionStorage.removeItem(PENDING_EMAIL_KEY);
    } catch {
      // Private mode: the verify step just starts with an empty field.
    }
  },

  getCachedProfile(userId: string): AccountProfile | null {
    try {
      const raw = localStorage.getItem(PROFILE_CACHE_PREFIX + userId);
      return raw ? (JSON.parse(raw) as AccountProfile) : null;
    } catch {
      return null;
    }
  },

  /** Username for a verified email cached on this device (lets email login work offline). */
  findCachedUsernameByEmail(email: string): string | null {
    const target = normalizeEmail(email);
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(PROFILE_CACHE_PREFIX)) continue;
        const p = JSON.parse(localStorage.getItem(key) ?? 'null') as AccountProfile | null;
        if (p?.email === target && p.emailVerifiedAt) return p.username;
      }
    } catch {
      return null;
    }
    return null;
  },

  async fetchProfile(): Promise<AccountProfile | null> {
    if (!isSupabaseConfigured || !supabase || !navigator.onLine) return null;
    const { data, error } = await supabase.rpc('get_my_profile');
    if (error || !data) return null;
    return rememberProfile(toProfile(data as Record<string, unknown>));
  },

  async updateProfile(patch: {
    displayName?: string;
    phone?: string;
    language?: SupportedLanguage;
    avatarUrl?: string;
    clearAvatar?: boolean;
  }): Promise<AccountProfile> {
    const client = requireClient();
    const { data, error } = await client.rpc('update_my_profile', {
      p_display_name: patch.displayName ?? null,
      p_phone: patch.phone ?? null,
      p_language: patch.language ?? null,
      p_avatar_url: patch.avatarUrl ?? null,
      p_clear_avatar: Boolean(patch.clearAvatar),
    });
    if (error || !data) throw mapRpcError(error ?? {});
    return rememberProfile(toProfile(data as Record<string, unknown>));
  },

  async sendEmailCode(
    email: string,
    lang: SupportedLanguage,
  ): Promise<{ alreadyVerified?: boolean; cooldownSeconds?: number }> {
    return invokeAccount('send_email_code', { email: normalizeEmail(email), lang });
  },

  async verifyEmailCode(code: string): Promise<AccountProfile | null> {
    await invokeAccount('verify_email_code', { code });
    return accountRepo.fetchProfile();
  },

  async requestPasswordReset(identifier: string, lang: SupportedLanguage): Promise<void> {
    await invokeAccount('request_password_reset', { identifier: identifier.trim(), lang });
  },

  async resetPassword(identifier: string, code: string, newPassword: string): Promise<string> {
    const res = await invokeAccount<{ username: string }>('reset_password', {
      identifier: identifier.trim(),
      code,
      newPassword,
    });
    // Update the offline login cache so the new password also works without internet.
    const cached = await metaDb.authAccounts.where('username').equals(res.username).first();
    if (cached) await metaDb.authAccounts.update(cached.id, await freshSecret(newPassword));
    return res.username;
  },

  /** Resolves an email address to the username to sign in with (password is checked too). */
  async resolveEmailLogin(email: string, password: string): Promise<string> {
    if (!navigator.onLine) {
      const cached = accountRepo.findCachedUsernameByEmail(email);
      if (cached) return cached;
      throw new AccountError('auth.errors.offlineFirstLogin');
    }
    const res = await invokeAccount<{ username: string }>('resolve_login', {
      email: normalizeEmail(email),
      password,
    }).catch((err: unknown) => {
      if (err instanceof AccountError && err.message === 'account.errors.invalid_credentials') {
        throw new AccountError('auth.errors.invalidCredentials');
      }
      throw err;
    });
    return normalizeUsername(res.username);
  },

  async changePassword(input: {
    session: LocalSession;
    currentPassword: string;
    newPassword: string;
    signOutOthers: boolean;
  }): Promise<number> {
    const res = await invokeAccount<{ signedOut: number }>('change_password', {
      currentPassword: input.currentPassword,
      newPassword: input.newPassword,
      signOutOthers: input.signOutOthers,
      currentDeviceId: getOrCreateDeviceId(),
    });
    if (await metaDb.authAccounts.get(input.session.userId)) {
      await metaDb.authAccounts.update(input.session.userId, await freshSecret(input.newPassword));
    }
    return res.signedOut ?? 0;
  },

  /** Fire-and-forget: emails the owner when this device's session is brand new. */
  notifyNewDevice(deviceSessionId: string, lang: string): void {
    if (!isSupabaseConfigured || !supabase || !navigator.onLine) return;
    void supabase.functions
      .invoke('account', { body: { action: 'new_device_alert', deviceSessionId, lang } })
      .catch(() => undefined);
  },

  async listDevices(me: { userId: string; orgId: string; role: string }): Promise<DeviceSession[]> {
    const client = requireClient();
    let query = client
      .from('device_sessions')
      .select('id, user_id, device_id, device_label, role, created_at, last_seen_at, expires_at')
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('last_seen_at', { ascending: false });
    query = me.role === 'owner' ? query.eq('org_id', me.orgId) : query.eq('user_id', me.userId);
    const { data, error } = await query;
    if (error) throw new AccountError('account.errors.server_error');

    const rows = data ?? [];
    const userIds = [...new Set(rows.map((r) => r.user_id as string))];
    const { data: people } = userIds.length
      ? await client
          .from('profiles')
          .select('user_id, display_name, avatar_url')
          .in('user_id', userIds)
      : { data: [] };
    const byId = new Map((people ?? []).map((p) => [p.user_id as string, p]));
    const thisDevice = getOrCreateDeviceId();

    return rows.map((r) => {
      const person = byId.get(r.user_id as string);
      const isMine = r.user_id === me.userId;
      return {
        id: r.id as string,
        userId: r.user_id as string,
        deviceId: r.device_id as string,
        label: r.device_label as string,
        role: r.role as string,
        createdAt: r.created_at as string,
        lastSeenAt: r.last_seen_at as string,
        expiresAt: r.expires_at as string,
        isMine,
        isCurrent: isMine && r.device_id === thisDevice,
        personName: (person?.display_name as string | undefined) ?? '',
        personAvatarUrl: (person?.avatar_url as string | null | undefined) ?? null,
      };
    });
  },

  async signOutDevice(sessionId: string): Promise<void> {
    const { error } = await requireClient().rpc('revoke_device_session', {
      p_session_id: sessionId,
      p_revoke_all: false,
      p_target_user_id: null,
    });
    if (error) throw new AccountError('account.errors.server_error');
  },

  async signOutOtherDevices(): Promise<number> {
    const { data, error } = await requireClient().rpc('revoke_other_device_sessions', {
      p_current_device_id: getOrCreateDeviceId(),
    });
    if (error) throw new AccountError('account.errors.server_error');
    return Number(data ?? 0);
  },

  /** Owner only: ends every device of one team member. */
  async signOutPerson(userId: string): Promise<void> {
    const { error } = await requireClient().rpc('revoke_device_session', {
      p_session_id: null,
      p_revoke_all: true,
      p_target_user_id: userId,
    });
    if (error) throw new AccountError('account.errors.server_error');
  },
};
