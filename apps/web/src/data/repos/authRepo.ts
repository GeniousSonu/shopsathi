import {
  DEFAULT_COIN_RULES,
  DEFAULT_MAX_DISCOUNT_PERCENT,
  ROLE_PRESETS,
  computeSlidingExpiryMs,
  generateShopCode,
  getDefaultSessionDays,
  getPreloadedCategories,
  isDeviceSessionValid,
  mapAuthError,
  normalizeUsername,
  toAuthEmail,
  type BusinessType,
  type CoinRules,
  type RoleName,
  type SupportedLanguage,
} from '@tillivo/shared';
import {
  db,
  deleteOrgDb,
  getOrgDb,
  metaDb,
  setActiveOrgDb,
  type LocalAuthAccount,
  type LocalBusiness,
  type LocalOrganization,
  type LocalSession,
} from '../../lib/db';
import {
  freshSecret,
  generateRecoveryCodes,
  generateUuid,
  hashSaltedSecret,
  randomHex,
} from '../../lib/crypto';
import { extractEdgeError } from '../../lib/edgeError';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { authenticateWithPasskey } from '../../lib/passkey';
import { broadcastAuthSync, flushOutboxWithTimeout } from '../sync/silentSync';
import { enqueueOutbox, requestPersistentStorage } from '../sync/syncEngine';

const MAX_PIN_ATTEMPTS = 5;
const LOCK_MINUTES = 10;
const ONLINE_VERIFY_TIMEOUT_MS = 8000;

/**
 * Asks Supabase whether the password is right (and starts the cloud session if so).
 * true/false = the server answered; null = offline, timed out or server error (use the cache).
 */
async function verifyPasswordOnline(username: string, password: string): Promise<boolean | null> {
  if (!isSupabaseConfigured || !supabase || !navigator.onLine) return null;
  const res = await Promise.race([
    supabase.auth.signInWithPassword({ email: toAuthEmail(username), password }),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ONLINE_VERIFY_TIMEOUT_MS)),
  ]).catch(() => null);
  if (!res) return null;
  if (res.data?.session) return true;
  const status = res.error?.status ?? 0;
  if (status === 429) throw new AuthRepoError('auth.errors.rateLimited');
  return status >= 400 && status < 500 && status !== 408 ? false : null;
}
const LAST_SIGNIN_KEY = 'tillivo:last_signin';
const RECOVERY_PENDING_KEY = 'tillivo:recovery_pending';

export class AuthRepoError extends Error {
  detailCode?: string;
  constructor(message: string, detailCode?: string) {
    super(message);
    this.name = 'AuthRepoError';
    this.detailCode = detailCode;
  }
}

export interface LastSignInHint {
  mode: 'owner' | 'staff';
  username: string;
  displayName: string;
  shopCode?: string;
}

export interface PendingRecoveryBanner {
  shopCode: string;
  codes: string[];
}

function saveLastSignInHint(hint: LastSignInHint): void {
  try {
    localStorage.setItem(LAST_SIGNIN_KEY, JSON.stringify(hint));
  } catch {
    // ignore storage errors
  }
}

export function getPendingRecoveryBanner(): PendingRecoveryBanner | null {
  try {
    const raw = localStorage.getItem(RECOVERY_PENDING_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PendingRecoveryBanner;
  } catch {
    return null;
  }
}

export function dismissPendingRecoveryBanner(): void {
  try {
    localStorage.removeItem(RECOVERY_PENDING_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getStoredActiveBusinessId(userId: string): string | null {
  try {
    return localStorage.getItem(`tillivo:active_biz:${userId}`);
  } catch {
    return null;
  }
}

export function saveStoredActiveBusinessId(userId: string, businessId: string): void {
  try {
    localStorage.setItem(`tillivo:active_biz:${userId}`, businessId);
  } catch {
    // ignore storage errors
  }
}

export interface OwnerSignUpInput {
  shopName: string;
  ownerName?: string;
  username: string;
  password: string;
  language: SupportedLanguage;
  idempotencyKey?: string;
}

export interface OwnerSignUpResult {
  session: LocalSession;
  shopCode: string;
  recoveryCodes: string[];
}

export interface StaffLoginInput {
  shopCode: string;
  username: string;
  pin: string;
}

export interface OnboardingInput {
  orgId: string;
  businessId: string;
  language: SupportedLanguage;
  businessType: BusinessType;
  upiId?: string;
  coinRules?: CoinRules;
}

export interface CreateStaffInput {
  orgId: string;
  businessId: string | null;
  shopCode: string;
  displayName: string;
  username: string;
  pin: string;
  role: 'manager' | 'cashier';
  maxDiscountPercent?: number;
}

function sessionExpiryIso(role: RoleName = 'owner', staffDays = 7): string {
  const days = getDefaultSessionDays(role, staffDays);
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

function throwMappedAuthError(input: Parameters<typeof mapAuthError>[0]): never {
  const mapped = mapAuthError(input);
  throw new AuthRepoError(mapped.key, mapped.detailCode);
}

export const authRepo = {
  getLastSignInHint(): LastSignInHint | null {
    try {
      const raw = localStorage.getItem(LAST_SIGNIN_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as LastSignInHint;
    } catch {
      return null;
    }
  },

  async listLocalAccounts(): Promise<
    Array<{ id: string; username: string; displayName: string; role: RoleName; shopCode: string }>
  > {
    const rows = await metaDb.authAccounts.filter((a) => a.active).toArray();
    return rows.map((r) => ({
      id: r.id,
      username: r.username,
      displayName: r.displayName,
      role: r.role as RoleName,
      shopCode: r.shopCode,
    }));
  },

  async getCurrentSession(): Promise<LocalSession | null> {
    const session = await metaDb.sessions.get('current');
    if (!session) return null;
    const createdAt =
      (session as LocalSession & { createdAt?: string }).createdAt ?? session.updatedAt;
    const check = isDeviceSessionValid({
      createdAt,
      expiresAt: session.expiresAt,
      revokedAt: null,
    });
    if (!check.valid) {
      await metaDb.sessions.delete('current');
      return null;
    }
    setActiveOrgDb(session.orgId);

    // Slide local expiry forward on active use (at most once per hour)
    const nowMs = Date.now();
    const updatedMs = new Date(session.updatedAt).getTime();
    if (Number.isFinite(updatedMs) && nowMs - updatedMs > 60 * 60 * 1000) {
      const days = getDefaultSessionDays(session.role);
      const createdMs = new Date(createdAt).getTime() || updatedMs;
      const nextExp = new Date(computeSlidingExpiryMs(nowMs, days, createdMs)).toISOString();
      await metaDb.sessions.update('current', {
        expiresAt: nextExp,
        updatedAt: new Date(nowMs).toISOString(),
      });
    }
    return session;
  },

  async getActiveOrganization(orgId: string): Promise<LocalOrganization | null> {
    return (await db.organizations.get(orgId)) ?? null;
  },

  async getActiveBusiness(businessId: string): Promise<LocalBusiness | null> {
    return (await db.businesses.get(businessId)) ?? null;
  },

  async listBusinesses(orgId: string): Promise<LocalBusiness[]> {
    return db.businesses.where('orgId').equals(orgId).toArray();
  },

  async ownerSignUp(input: OwnerSignUpInput): Promise<OwnerSignUpResult> {
    const cleanUsername = normalizeUsername(input.username);
    if (cleanUsername.length < 3) {
      throw new AuthRepoError('auth.errors.usernameShort');
    }
    if (String(input.password).length < 6) {
      throw new AuthRepoError('auth.errors.passwordShort');
    }

    const ownerName = (input.ownerName ?? input.shopName).trim();
    const now = new Date().toISOString();
    let userId = generateUuid();
    let orgId = generateUuid();
    let businessId = generateUuid();
    let shopCode = generateShopCode(input.shopName, String(Math.floor(10 + Math.random() * 90)));
    let recoveryCodes = generateRecoveryCodes(10);

    if (isSupabaseConfigured && supabase) {
      if (!navigator.onLine) {
        throw new AuthRepoError('auth.errors.offlineSignup');
      }

      const { data, error } = await supabase.functions.invoke('owner-signup', {
        body: {
          shopName: input.shopName.trim(),
          ownerName,
          username: cleanUsername,
          password: input.password,
          language: input.language,
          idempotencyKey: input.idempotencyKey,
        },
      });

      if (error || !data?.userId) {
        const extracted = await extractEdgeError(error);
        throwMappedAuthError({
          code: extracted.code,
          message: extracted.message,
          status: (error as { context?: { status?: number } } | null)?.context?.status,
        });
      }

      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: toAuthEmail(cleanUsername),
        password: input.password,
      });
      if (signInErr) {
        throwMappedAuthError({
          message: signInErr.message,
          status: signInErr.status,
        });
      }

      userId = data.userId;
      orgId = data.orgId;
      businessId = data.businessId;
      shopCode = data.shopCode;
      recoveryCodes = data.recoveryCodes;
    } else {
      // Offline/unit-test fallback only when Supabase is not configured
      const existing = await metaDb.authAccounts.where('username').equals(cleanUsername).first();
      if (existing) {
        throw new AuthRepoError('auth.errors.usernameTaken');
      }
    }

    const salt = randomHex(16);
    const secretHash = await hashSaltedSecret(input.password, salt);

    const org: LocalOrganization = {
      id: orgId,
      name: input.shopName.trim(),
      coinRules: { ...DEFAULT_COIN_RULES },
      createdAt: now,
      updatedAt: now,
    };

    const business: LocalBusiness = {
      id: businessId,
      orgId,
      name: input.shopName.trim(),
      type: 'general',
      code: shopCode,
      address: '',
      phone: '',
      gstin: null,
      upiId: null,
      receiptFooter: '',
      printerPaper: 58,
      allowNegativeStock: true,
      roundOffEnabled: true,
      requirePinForRedeem: false,
      coinOverride: null,
      createdAt: now,
      updatedAt: now,
    };

    const account: LocalAuthAccount = {
      id: userId,
      orgId,
      businessId: null,
      shopCode,
      username: cleanUsername,
      displayName: ownerName,
      role: 'owner',
      permissions: ROLE_PRESETS.owner,
      maxDiscountPercent: 100,
      active: true,
      salt,
      secretHash,
      failedAttempts: 0,
      lockedUntil: null,
      language: input.language,
      createdAt: now,
      updatedAt: now,
    };

    const session: LocalSession = {
      key: 'current',
      userId,
      orgId,
      activeBusinessId: businessId,
      displayName: ownerName,
      username: cleanUsername,
      role: 'owner',
      permissions: ROLE_PRESETS.owner,
      maxDiscountPercent: 100,
      onboardingCompleted: false,
      expiresAt: sessionExpiryIso(),
      updatedAt: now,
    };

    const orgDb = setActiveOrgDb(orgId);
    await orgDb.transaction('rw', [orgDb.organizations, orgDb.businesses], async () => {
      await orgDb.organizations.put(org);
      await orgDb.businesses.put(business);
    });
    await metaDb.transaction('rw', [metaDb.authAccounts, metaDb.sessions], async () => {
      await metaDb.authAccounts.put(account);
      await metaDb.sessions.put(session);
    });
    void requestPersistentStorage();
    broadcastAuthSync({ type: 'login', orgId });

    saveLastSignInHint({
      mode: 'owner',
      username: cleanUsername,
      displayName: ownerName,
      shopCode,
    });

    try {
      localStorage.setItem(
        RECOVERY_PENDING_KEY,
        JSON.stringify({ shopCode, codes: recoveryCodes }),
      );
    } catch {
      // ignore storage errors
    }

    return { session, shopCode, recoveryCodes };
  },

  async ownerLogin(username: string, password: string): Promise<LocalSession> {
    const cleanUsername = normalizeUsername(username);
    if (cleanUsername.length < 3) {
      throw new AuthRepoError('auth.errors.invalidCredentials');
    }

    const account = await metaDb.authAccounts.where('username').equals(cleanUsername).first();

    // 1. Cached device login (works both offline & fast-path online)
    if (account) {
      if (account.role !== 'owner' || !account.active) {
        throw new AuthRepoError('auth.errors.invalidCredentials');
      }

      if (account.lockedUntil && new Date(account.lockedUntil).getTime() > Date.now()) {
        throw new AuthRepoError('auth.errors.accountLocked');
      }

      // Online, the server decides (the password may have been changed or reset on another
      // device). Offline or unreachable, fall back to the hash cached on this device.
      const serverVerdict = await verifyPasswordOnline(cleanUsername, password);
      const localMatch = (await hashSaltedSecret(password, account.salt)) === account.secretHash;
      if (!(serverVerdict ?? localMatch)) {
        const nextAttempts = account.failedAttempts + 1;
        const locked = nextAttempts >= MAX_PIN_ATTEMPTS;
        await metaDb.authAccounts.update(account.id, {
          failedAttempts: locked ? 0 : nextAttempts,
          lockedUntil: locked ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null,
          updatedAt: new Date().toISOString(),
        });
        throw new AuthRepoError(
          locked ? 'auth.errors.accountLocked' : 'auth.errors.invalidCredentials',
        );
      }

      const passwordChangedElsewhere = serverVerdict === true && !localMatch;
      if (account.failedAttempts > 0 || account.lockedUntil || passwordChangedElsewhere) {
        await metaDb.authAccounts.update(account.id, {
          failedAttempts: 0,
          lockedUntil: null,
          ...(passwordChangedElsewhere ? await freshSecret(password) : {}),
          updatedAt: new Date().toISOString(),
        });
      }

      const orgDb = setActiveOrgDb(account.orgId);
      const businesses = await orgDb.businesses.where('orgId').equals(account.orgId).toArray();
      const firstBiz = businesses[0];
      if (!firstBiz) {
        throw new AuthRepoError('auth.errors.missingShopData', 'ERR_NO_LOCAL_BUSINESS');
      }

      const session: LocalSession = {
        key: 'current',
        userId: account.id,
        orgId: account.orgId,
        activeBusinessId: firstBiz.id,
        displayName: account.displayName,
        username: account.username,
        role: account.role,
        permissions: account.permissions,
        maxDiscountPercent: account.maxDiscountPercent,
        onboardingCompleted: true,
        expiresAt: sessionExpiryIso(account.role as RoleName),
        updatedAt: new Date().toISOString(),
      };
      await metaDb.sessions.put(session);
      void requestPersistentStorage();
      broadcastAuthSync({ type: 'login', orgId: account.orgId });
      saveLastSignInHint({
        mode: 'owner',
        username: account.username,
        displayName: account.displayName,
        shopCode: account.shopCode,
      });

      if (serverVerdict === null && isSupabaseConfigured && supabase && navigator.onLine) {
        // Server was unreachable just now; try to get a cloud session in the background.
        void supabase.auth
          .signInWithPassword({
            email: toAuthEmail(cleanUsername),
            password,
          })
          .catch(() => undefined);
      }

      return session;
    }

    // 2. First login on a new device / incognito / cleared storage
    if (!isSupabaseConfigured || !supabase) {
      throw new AuthRepoError('auth.errors.invalidCredentials');
    }

    if (!navigator.onLine) {
      throw new AuthRepoError('auth.errors.offlineFirstLogin');
    }

    const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
      email: toAuthEmail(cleanUsername),
      password,
    });

    if (authErr || !authData.user) {
      throwMappedAuthError({
        message: authErr?.message,
        status: authErr?.status,
      });
    }

    const userId = authData.user.id;

    // Auth succeeded! Now hydrate profile, membership, org, and businesses.
    // Never claim wrong password or sign out if shop data is missing.
    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('user_id, org_id, display_name, username, language')
      .eq('user_id', userId)
      .maybeSingle();

    if (profErr || !profile) {
      throw new AuthRepoError('auth.errors.missingShopData', 'ERR_PROFILE_MISSING');
    }

    const [
      { data: org, error: orgErr },
      { data: membership, error: memErr },
      { data: bizRows, error: bizErr },
    ] = await Promise.all([
      supabase
        .from('organizations')
        .select('id, name, coin_rules, is_demo, demo_expires_at, created_at, updated_at')
        .eq('id', profile.org_id)
        .maybeSingle(),
      supabase
        .from('memberships')
        .select('role, permissions, max_discount_percent, active, business_id')
        .eq('user_id', userId)
        .eq('org_id', profile.org_id)
        .maybeSingle(),
      supabase
        .from('businesses')
        .select('*')
        .eq('org_id', profile.org_id)
        .order('created_at', { ascending: true }),
    ]);

    if (
      orgErr ||
      !org ||
      memErr ||
      !membership ||
      !membership.active ||
      bizErr ||
      !bizRows?.length
    ) {
      throw new AuthRepoError('auth.errors.missingShopData', 'ERR_ORG_DATA_MISSING');
    }

    const now = new Date().toISOString();
    const localOrg: LocalOrganization = {
      id: org.id,
      name: org.name,
      coinRules: (org.coin_rules as CoinRules) ?? { ...DEFAULT_COIN_RULES },
      createdAt: org.created_at ?? now,
      updatedAt: org.updated_at ?? now,
    };

    const localBusinesses: LocalBusiness[] = bizRows.map((b) => ({
      id: b.id,
      orgId: b.org_id,
      name: b.name,
      type: (b.type as BusinessType) ?? 'general',
      code: b.code,
      address: b.address ?? '',
      phone: b.phone ?? '',
      gstin: b.gstin ?? null,
      upiId: b.upi_id ?? null,
      receiptFooter: b.receipt_footer ?? '',
      printerPaper: b.printer_paper === 80 ? 80 : 58,
      allowNegativeStock: b.allow_negative_stock ?? true,
      roundOffEnabled: b.round_off_enabled ?? true,
      requirePinForRedeem: b.require_pin_for_redeem ?? false,
      coinOverride: (b.coin_override as CoinRules | null) ?? null,
      createdAt: b.created_at ?? now,
      updatedAt: b.updated_at ?? now,
    }));

    const firstBiz = localBusinesses[0]!;
    const salt = randomHex(16);
    const secretHash = await hashSaltedSecret(password, salt);
    const role = (membership.role as RoleName) ?? 'owner';
    const permissions = ROLE_PRESETS[role] ?? ROLE_PRESETS.owner;

    const localAccount: LocalAuthAccount = {
      id: userId,
      orgId: localOrg.id,
      businessId: membership.business_id ?? null,
      shopCode: firstBiz.code,
      username: cleanUsername,
      displayName: profile.display_name,
      role,
      permissions,
      maxDiscountPercent: membership.max_discount_percent ?? 100,
      active: true,
      salt,
      secretHash,
      failedAttempts: 0,
      lockedUntil: null,
      language: (profile.language as SupportedLanguage) ?? 'en',
      createdAt: now,
      updatedAt: now,
    };

    const storedBizId = getStoredActiveBusinessId(userId);
    const activeBiz =
      (storedBizId ? localBusinesses.find((b) => b.id === storedBizId) : undefined) ?? firstBiz;
    saveStoredActiveBusinessId(userId, activeBiz.id);
    const orgOnboardingState = (org as { onboarding_state?: string }).onboarding_state;
    const onboardingCompleted = orgOnboardingState ? orgOnboardingState === 'completed' : true;

    const session: LocalSession = {
      key: 'current',
      userId,
      orgId: localOrg.id,
      activeBusinessId: activeBiz.id,
      displayName: profile.display_name,
      username: cleanUsername,
      role,
      permissions,
      maxDiscountPercent: membership.max_discount_percent ?? 100,
      onboardingCompleted,
      expiresAt: sessionExpiryIso(),
      updatedAt: now,
    };

    const orgDb = setActiveOrgDb(localOrg.id);
    await orgDb.transaction('rw', [orgDb.organizations, orgDb.businesses], async () => {
      await orgDb.organizations.put(localOrg);
      await orgDb.businesses.bulkPut(localBusinesses);
    });
    await metaDb.transaction('rw', [metaDb.authAccounts, metaDb.sessions], async () => {
      await metaDb.authAccounts.put(localAccount);
      await metaDb.sessions.put(session);
    });
    void requestPersistentStorage();
    broadcastAuthSync({ type: 'login', orgId: localOrg.id });

    saveLastSignInHint({
      mode: 'owner',
      username: cleanUsername,
      displayName: profile.display_name,
      shopCode: firstBiz.code,
    });

    return session;
  },

  async createLocalStaff(input: CreateStaffInput): Promise<LocalAuthAccount> {
    const cleanUsername = normalizeUsername(input.username);
    if (cleanUsername.length < 3) {
      throw new AuthRepoError('auth.errors.usernameShort');
    }
    const shopCode = input.shopCode.trim().toUpperCase();
    const now = new Date().toISOString();
    let userId = generateUuid();

    if (isSupabaseConfigured && supabase && navigator.onLine) {
      const { data, error } = await supabase.functions.invoke('staff-create', {
        body: {
          orgId: input.orgId,
          businessId: input.businessId,
          shopCode,
          displayName: input.displayName,
          username: cleanUsername,
          pin: input.pin,
          role: input.role,
          permissions: ROLE_PRESETS[input.role],
          maxDiscountPercent: input.maxDiscountPercent ?? DEFAULT_MAX_DISCOUNT_PERCENT[input.role],
        },
      });
      if (error || !data?.userId) {
        const extracted = await extractEdgeError(error);
        throw new AuthRepoError(extracted.message || 'auth.errors.staffCreateFailed');
      }
      userId = data.userId;
    }

    const salt = randomHex(16);
    const secretHash = await hashSaltedSecret(input.pin, salt);
    const account: LocalAuthAccount = {
      id: userId,
      orgId: input.orgId,
      businessId: input.businessId,
      shopCode,
      username: cleanUsername,
      displayName: input.displayName.trim(),
      role: input.role,
      permissions: ROLE_PRESETS[input.role],
      maxDiscountPercent: input.maxDiscountPercent ?? DEFAULT_MAX_DISCOUNT_PERCENT[input.role],
      active: true,
      salt,
      secretHash,
      failedAttempts: 0,
      lockedUntil: null,
      language: 'en',
      createdAt: now,
      updatedAt: now,
    };
    await metaDb.authAccounts.put(account);
    return account;
  },

  async staffLogin(input: StaffLoginInput): Promise<LocalSession> {
    const shopCode = input.shopCode.trim().toUpperCase();
    const username = normalizeUsername(input.username);

    const account = await metaDb.authAccounts
      .where('[shopCode+username]')
      .equals([shopCode, username])
      .first();

    if (account) {
      if (!account.active) {
        throw new AuthRepoError('auth.errors.invalidPin');
      }

      if (account.lockedUntil && new Date(account.lockedUntil).getTime() > Date.now()) {
        throw new AuthRepoError('auth.errors.accountLocked');
      }

      const candidate = await hashSaltedSecret(input.pin, account.salt);
      if (candidate !== account.secretHash) {
        const nextAttempts = account.failedAttempts + 1;
        const locked = nextAttempts >= MAX_PIN_ATTEMPTS;
        await metaDb.authAccounts.update(account.id, {
          failedAttempts: locked ? 0 : nextAttempts,
          lockedUntil: locked ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null,
          updatedAt: new Date().toISOString(),
        });
        throw new AuthRepoError(locked ? 'auth.errors.accountLocked' : 'auth.errors.invalidPin');
      }

      if (account.failedAttempts > 0 || account.lockedUntil) {
        await metaDb.authAccounts.update(account.id, {
          failedAttempts: 0,
          lockedUntil: null,
          updatedAt: new Date().toISOString(),
        });
      }

      const orgDb = setActiveOrgDb(account.orgId);
      const businesses = await orgDb.businesses.where('orgId').equals(account.orgId).toArray();
      const activeBusinessId = account.businessId ?? businesses[0]?.id ?? '';

      const session: LocalSession = {
        key: 'current',
        userId: account.id,
        orgId: account.orgId,
        activeBusinessId,
        displayName: account.displayName,
        username: account.username,
        role: account.role as RoleName,
        permissions: account.permissions,
        maxDiscountPercent: account.maxDiscountPercent,
        onboardingCompleted: true,
        expiresAt: sessionExpiryIso(account.role as RoleName),
        updatedAt: new Date().toISOString(),
      };
      await metaDb.sessions.put(session);
      void requestPersistentStorage();
      broadcastAuthSync({ type: 'login', orgId: account.orgId });
      saveLastSignInHint({
        mode: 'staff',
        username: account.username,
        displayName: account.displayName,
        shopCode,
      });

      if (isSupabaseConfigured && supabase && navigator.onLine) {
        void supabase.functions
          .invoke('staff-login', { body: { shopCode, username, pin: input.pin } })
          .catch(() => undefined);
      }

      return session;
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new AuthRepoError('auth.errors.invalidPin');
    }

    if (!navigator.onLine) {
      throw new AuthRepoError('auth.errors.offlineFirstLogin');
    }

    const { data, error } = await supabase.functions.invoke('staff-login', {
      body: { shopCode, username, pin: input.pin },
    });

    if (error || !data?.userId) {
      const extracted = await extractEdgeError(error);
      throwMappedAuthError({
        code: extracted.code,
        message: extracted.message,
        status: (error as { context?: { status?: number } } | null)?.context?.status ?? 401,
        isStaff: true,
      });
    }

    const org = data.organization as Record<string, unknown> | null;
    const profile = data.profile as Record<string, unknown> | null;
    const membership = data.membership as Record<string, unknown> | null;
    const bizRows = (data.businesses as Array<Record<string, unknown>>) ?? [];

    if (!org || !profile || !membership || bizRows.length === 0) {
      throw new AuthRepoError('auth.errors.missingShopData', 'ERR_STAFF_ORG_MISSING');
    }

    const now = new Date().toISOString();
    const localOrg: LocalOrganization = {
      id: String(org.id),
      name: String(org.name),
      coinRules: (org.coin_rules as CoinRules) ?? { ...DEFAULT_COIN_RULES },
      createdAt: String(org.created_at ?? now),
      updatedAt: String(org.updated_at ?? now),
    };

    const localBusinesses: LocalBusiness[] = bizRows.map((b) => ({
      id: String(b.id),
      orgId: String(b.org_id),
      name: String(b.name),
      type: (b.type as BusinessType) ?? 'general',
      code: String(b.code),
      address: String(b.address ?? ''),
      phone: String(b.phone ?? ''),
      gstin: (b.gstin as string | null) ?? null,
      upiId: (b.upi_id as string | null) ?? null,
      receiptFooter: String(b.receipt_footer ?? ''),
      printerPaper: b.printer_paper === 80 ? 80 : 58,
      allowNegativeStock: Boolean(b.allow_negative_stock ?? true),
      roundOffEnabled: Boolean(b.round_off_enabled ?? true),
      requirePinForRedeem: Boolean(b.require_pin_for_redeem ?? false),
      coinOverride: (b.coin_override as CoinRules | null) ?? null,
      createdAt: String(b.created_at ?? now),
      updatedAt: String(b.updated_at ?? now),
    }));

    const role = (membership.role as RoleName) ?? 'cashier';
    const permissions = ROLE_PRESETS[role] ?? ROLE_PRESETS.cashier;
    const activeBusinessId =
      (membership.business_id as string | null) ?? localBusinesses[0]?.id ?? '';
    const salt = randomHex(16);
    const secretHash = await hashSaltedSecret(input.pin, salt);
    const displayName = String(profile.display_name ?? username);

    const localAccount: LocalAuthAccount = {
      id: String(data.userId),
      orgId: localOrg.id,
      businessId: (membership.business_id as string | null) ?? null,
      shopCode,
      username,
      displayName,
      role,
      permissions,
      maxDiscountPercent: Number(membership.max_discount_percent ?? 10),
      active: true,
      salt,
      secretHash,
      failedAttempts: 0,
      lockedUntil: null,
      language: (profile.language as SupportedLanguage) ?? 'en',
      createdAt: now,
      updatedAt: now,
    };

    const session: LocalSession = {
      key: 'current',
      userId: String(data.userId),
      orgId: localOrg.id,
      activeBusinessId,
      displayName,
      username,
      role,
      permissions,
      maxDiscountPercent: Number(membership.max_discount_percent ?? 10),
      onboardingCompleted: true,
      expiresAt: sessionExpiryIso(),
      updatedAt: now,
    };

    const orgDb = setActiveOrgDb(localOrg.id);
    await orgDb.transaction('rw', [orgDb.organizations, orgDb.businesses], async () => {
      await orgDb.organizations.put(localOrg);
      await orgDb.businesses.bulkPut(localBusinesses);
    });
    await metaDb.transaction('rw', [metaDb.authAccounts, metaDb.sessions], async () => {
      await metaDb.authAccounts.put(localAccount);
      await metaDb.sessions.put(session);
    });
    void requestPersistentStorage();
    broadcastAuthSync({ type: 'login', orgId: localOrg.id });

    saveLastSignInHint({
      mode: 'staff',
      username,
      displayName,
      shopCode,
    });

    return session;
  },

  async completeOnboarding(input: OnboardingInput): Promise<LocalSession> {
    const now = new Date().toISOString();
    const preloaded = getPreloadedCategories(input.businessType, input.language);
    const orgDb = getOrgDb(input.orgId);
    const seededCategories: Array<{
      id: string;
      businessId: string;
      name: string;
      sortOrder: number;
      createdAt: string;
      updatedAt: string;
    }> = [];

    await orgDb.transaction(
      'rw',
      [orgDb.organizations, orgDb.businesses, orgDb.categories, orgDb.outbox],
      async () => {
        if (input.coinRules) {
          await orgDb.organizations.update(input.orgId, {
            coinRules: input.coinRules,
            updatedAt: now,
          });
        }
        await orgDb.businesses.update(input.businessId, {
          type: input.businessType,
          upiId: input.upiId?.trim() || null,
          updatedAt: now,
        });
        const updatedBiz = await orgDb.businesses.get(input.businessId);
        if (updatedBiz) {
          await enqueueOutbox(
            orgDb,
            'businesses',
            'upsert',
            updatedBiz.id,
            updatedBiz as unknown as Record<string, unknown>,
          );
        }

        const existingCats = await orgDb.categories
          .where('businessId')
          .equals(input.businessId)
          .count();
        if (existingCats === 0) {
          for (let i = 0; i < preloaded.length; i++) {
            const cat = {
              id: generateUuid(),
              businessId: input.businessId,
              name: preloaded[i]!,
              sortOrder: (i + 1) * 10,
              createdAt: now,
              updatedAt: now,
            };
            seededCategories.push(cat);
            await orgDb.categories.put(cat);
            await enqueueOutbox(
              orgDb,
              'categories',
              'upsert',
              cat.id,
              cat as unknown as Record<string, unknown>,
            );
          }
        }
      },
    );

    if (isSupabaseConfigured && supabase && navigator.onLine) {
      try {
        await supabase.rpc('complete_onboarding', {
          p_org_id: input.orgId,
          p_business_id: input.businessId,
          p_business_type: input.businessType,
          p_categories: seededCategories.map((c) => ({
            id: c.id,
            name: c.name,
            sort_order: c.sortOrder,
          })),
        });
      } catch {
        // Outbox already holds the businesses & categories upserts if RPC fails offline/transiently
      }
    }

    await metaDb.sessions.update('current', {
      onboardingCompleted: true,
      updatedAt: now,
    });

    const updated = await metaDb.sessions.get('current');
    if (!updated) throw new AuthRepoError('auth.errors.noSession');
    return updated;
  },

  async getPendingOutboxCount(orgId: string): Promise<number> {
    const orgDb = getOrgDb(orgId);
    return orgDb.outbox.where('status').equals('pending').count();
  },

  async removeLocalShop(orgId: string): Promise<void> {
    const orgDb = getOrgDb(orgId);
    let pending = await orgDb.outbox.where('status').equals('pending').count();
    if (pending > 0 && navigator.onLine) {
      await flushOutboxWithTimeout(orgId, 8000);
      pending = await orgDb.outbox.where('status').equals('pending').count();
    }
    if (pending > 0) {
      throw new AuthRepoError('settings.removeShopBlocked');
    }
    await deleteOrgDb(orgId);
    const accounts = await metaDb.authAccounts.where('orgId').equals(orgId).toArray();
    await metaDb.authAccounts.bulkDelete(accounts.map((a) => a.id));
    await metaDb.sessions.delete('current');
    if (isSupabaseConfigured && supabase && navigator.onLine) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    broadcastAuthSync({ type: 'logout' });
  },

  async logout(): Promise<void> {
    const session = await metaDb.sessions.get('current');
    if (session && navigator.onLine) {
      const pending = await getOrgDb(session.orgId)
        .outbox.where('status')
        .equals('pending')
        .count();
      if (pending > 0) {
        await flushOutboxWithTimeout(session.orgId, 8000);
      }
    }
    if (isSupabaseConfigured && supabase && navigator.onLine) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    await metaDb.sessions.delete('current');
    broadcastAuthSync({ type: 'logout' });
  },

  async updateStaffSessionDays(days: 7 | 15): Promise<void> {
    if (!isSupabaseConfigured || !supabase || !navigator.onLine) return;
    await supabase.rpc('update_org_auth_policy', {
      p_staff_session_days: days,
    });
  },

  async updateAllowStaffPasskeys(allow: boolean): Promise<void> {
    if (!isSupabaseConfigured || !supabase || !navigator.onLine) return;
    await supabase.rpc('update_org_auth_policy', {
      p_allow_staff_passkeys: allow,
    });
  },

  async loginWithPasskey(): Promise<LocalSession> {
    if (!isSupabaseConfigured || !supabase || !navigator.onLine) {
      throw new AuthRepoError('auth.errors.offlineFirstLogin');
    }
    const { userId } = await authenticateWithPasskey();

    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('user_id, org_id, display_name, username, language')
      .eq('user_id', userId)
      .maybeSingle();

    if (profErr || !profile) {
      throw new AuthRepoError('auth.errors.missingShopData', 'ERR_PROFILE_MISSING');
    }

    const [
      { data: org, error: orgErr },
      { data: membership, error: memErr },
      { data: bizRows, error: bizErr },
    ] = await Promise.all([
      supabase
        .from('organizations')
        .select('id, name, coin_rules, is_demo, demo_expires_at, created_at, updated_at')
        .eq('id', profile.org_id)
        .maybeSingle(),
      supabase
        .from('memberships')
        .select('role, permissions, max_discount_percent, active, business_id')
        .eq('user_id', userId)
        .eq('org_id', profile.org_id)
        .maybeSingle(),
      supabase.from('businesses').select('*').eq('org_id', profile.org_id),
    ]);

    if (orgErr || memErr || bizErr || !org || !membership || !bizRows?.length) {
      throw new AuthRepoError('auth.errors.missingShopData', 'ERR_ORG_MISSING');
    }

    const firstBiz = bizRows[0]!;
    const activeBizId = membership.business_id ?? firstBiz.id;
    const now = new Date().toISOString();
    setActiveOrgDb(org.id);

    await db.transaction('rw', [db.organizations, db.businesses], async () => {
      await db.organizations.put({
        id: org.id,
        name: org.name,
        coinRules: (org.coin_rules ?? DEFAULT_COIN_RULES) as CoinRules,
        createdAt: org.created_at ?? now,
        updatedAt: org.updated_at ?? now,
      });
      for (const b of bizRows) {
        await db.businesses.put({
          id: b.id,
          orgId: b.org_id,
          name: b.name,
          type: b.type as BusinessType,
          code: b.code,
          address: b.address ?? '',
          phone: b.phone ?? '',
          gstin: b.gstin ?? null,
          upiId: b.upi_id ?? null,
          receiptFooter: b.receipt_footer ?? '',
          printerPaper: (b.printer_paper === 80 ? 80 : 58) as 58 | 80,
          allowNegativeStock: b.allow_negative_stock ?? true,
          roundOffEnabled: b.round_off_enabled ?? true,
          requirePinForRedeem: b.require_pin_for_redeem ?? false,
          redeemVerification: (b.redeem_verification ?? 'off') as
            'off' | 'manager_pin' | 'whatsapp_otp',
          verifyCustomerPhone: b.verify_customer_phone ?? false,
          coinOverride: null,
          createdAt: b.created_at ?? now,
          updatedAt: b.updated_at ?? now,
        });
      }
    });

    const role = membership.role as RoleName;
    const session: LocalSession = {
      key: 'current',
      userId,
      orgId: org.id,
      activeBusinessId: activeBizId,
      displayName: profile.display_name,
      username: profile.username,
      role,
      permissions: (membership.permissions ?? ROLE_PRESETS[role]) as LocalSession['permissions'],
      maxDiscountPercent: membership.max_discount_percent ?? DEFAULT_MAX_DISCOUNT_PERCENT[role],
      onboardingCompleted: true,
      expiresAt: sessionExpiryIso(role),
      updatedAt: now,
    };
    await metaDb.sessions.put(session);
    void requestPersistentStorage();
    broadcastAuthSync({ type: 'login', orgId: org.id });
    return session;
  },
};
