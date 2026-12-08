import {
  DEFAULT_COIN_RULES,
  DEFAULT_MAX_DISCOUNT_PERCENT,
  ROLE_PRESETS,
  generateShopCode,
  getPreloadedCategories,
  type BusinessType,
  type CoinRules,
  type RoleName,
  type SupportedLanguage,
} from '@tillivo/shared';
import {
  db,
  type LocalAuthAccount,
  type LocalBusiness,
  type LocalOrganization,
  type LocalSession,
} from '../../lib/db';
import { generateRecoveryCodes, generateUuid, hashSaltedSecret, randomHex } from '../../lib/crypto';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

const SESSION_DAYS = 30;
const MAX_PIN_ATTEMPTS = 5;
const LOCK_MINUTES = 10;

export interface OwnerSignUpInput {
  shopName: string;
  ownerName: string;
  username: string;
  password: string;
  language: SupportedLanguage;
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
  upiId: string;
  coinRules: CoinRules;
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

function sessionExpiryIso(): string {
  return new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export const authRepo = {
  async getCurrentSession(): Promise<LocalSession | null> {
    const session = await db.sessions.get('current');
    if (!session) return null;
    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      await db.sessions.delete('current');
      return null;
    }
    const org = await db.organizations.get(session.orgId);
    if (org?.isDemo && org.demoExpiresAt && new Date(org.demoExpiresAt).getTime() <= Date.now()) {
      await db.sessions.delete('current');
      return null;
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
    const cleanUsername = input.username
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '');
    if (cleanUsername.length < 3) {
      throw new Error('auth.errors.usernameShort');
    }

    const existing = await db.authAccounts.where('username').equals(cleanUsername).first();
    if (existing) {
      throw new Error('auth.errors.usernameTaken');
    }

    const now = new Date().toISOString();
    let userId = generateUuid();
    let orgId = generateUuid();
    let businessId = generateUuid();
    let shopCode = generateShopCode(input.shopName, String(Math.floor(10 + Math.random() * 90)));
    let recoveryCodes = generateRecoveryCodes(10);

    if (isSupabaseConfigured && supabase && navigator.onLine) {
      const { data, error } = await supabase.functions.invoke('owner-signup', {
        body: {
          shopName: input.shopName,
          ownerName: input.ownerName,
          username: cleanUsername,
          password: input.password,
          language: input.language,
        },
      });
      if (error || !data?.userId) {
        let serverMsg: string | undefined;
        let serverCode: string | undefined;
        const ctx = (error as { context?: unknown } | null)?.context;
        if (ctx && typeof (ctx as Response).json === 'function') {
          try {
            const payload = (await (ctx as Response).clone().json()) as {
              error?: string;
              code?: string;
            };
            serverMsg = payload?.error;
            serverCode = payload?.code;
          } catch {
            // ignore non-JSON error body
          }
        }
        if (
          serverCode === 'username_taken' ||
          (serverMsg && /already\s+(been\s+)?registered|already\s+taken/i.test(serverMsg))
        ) {
          throw new Error('auth.errors.usernameTaken');
        }
        throw new Error(serverMsg || error?.message || 'auth.errors.signupFailed');
      }
      userId = data.userId;
      orgId = data.orgId;
      businessId = data.businessId;
      shopCode = data.shopCode;
      recoveryCodes = data.recoveryCodes;

      await supabase.auth.signInWithPassword({
        email: `${cleanUsername}@shop.local`,
        password: input.password,
      });
    }

    const salt = randomHex(16);
    const secretHash = await hashSaltedSecret(input.password, salt);

    const org: LocalOrganization = {
      id: orgId,
      name: input.shopName.trim(),
      coinRules: { ...DEFAULT_COIN_RULES },
      isDemo: false,
      demoExpiresAt: null,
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
      displayName: input.ownerName.trim(),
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
      displayName: input.ownerName.trim(),
      username: cleanUsername,
      role: 'owner',
      permissions: ROLE_PRESETS.owner,
      maxDiscountPercent: 100,
      onboardingCompleted: false,
      expiresAt: sessionExpiryIso(),
      updatedAt: now,
    };

    await db.transaction(
      'rw',
      [db.organizations, db.businesses, db.authAccounts, db.sessions],
      async () => {
        await db.organizations.put(org);
        await db.businesses.put(business);
        await db.authAccounts.put(account);
        await db.sessions.put(session);
      },
    );

    return { session, shopCode, recoveryCodes };
  },

  async ownerLogin(username: string, password: string): Promise<LocalSession> {
    const cleanUsername = username.trim().toLowerCase();

    if (isSupabaseConfigured && supabase && navigator.onLine) {
      const { error } = await supabase.auth.signInWithPassword({
        email: `${cleanUsername}@shop.local`,
        password,
      });
      if (error) {
        throw new Error('auth.errors.invalidCredentials');
      }
    }

    const account = await db.authAccounts.where('username').equals(cleanUsername).first();
    if (!account || account.role !== 'owner' || !account.active) {
      throw new Error('auth.errors.invalidCredentials');
    }

    const candidate = await hashSaltedSecret(password, account.salt);
    if (candidate !== account.secretHash) {
      throw new Error('auth.errors.invalidCredentials');
    }

    const businesses = await db.businesses.where('orgId').equals(account.orgId).toArray();
    const firstBiz = businesses[0];
    if (!firstBiz) {
      throw new Error('auth.errors.noBusiness');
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
      expiresAt: sessionExpiryIso(),
      updatedAt: new Date().toISOString(),
    };
    await db.sessions.put(session);
    return session;
  },

  async createLocalStaff(input: CreateStaffInput): Promise<LocalAuthAccount> {
    const cleanUsername = input.username
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '');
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
        throw new Error(error?.message ?? 'auth.errors.staffCreateFailed');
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
    await db.authAccounts.put(account);
    return account;
  },

  async staffLogin(input: StaffLoginInput): Promise<LocalSession> {
    const shopCode = input.shopCode.trim().toUpperCase();
    const username = input.username.trim().toLowerCase();

    if (isSupabaseConfigured && supabase && navigator.onLine) {
      const { data, error } = await supabase.functions.invoke('staff-login', {
        body: { shopCode, username, pin: input.pin },
      });
      if (error) {
        throw new Error(
          error.message?.includes('locked')
            ? 'auth.errors.accountLocked'
            : 'auth.errors.invalidPin',
        );
      }
      if (!data?.userId) {
        throw new Error('auth.errors.invalidPin');
      }
    }

    const account = await db.authAccounts
      .where('[shopCode+username]')
      .equals([shopCode, username])
      .first();

    if (!account || !account.active) {
      throw new Error('auth.errors.invalidPin');
    }

    if (account.lockedUntil && new Date(account.lockedUntil).getTime() > Date.now()) {
      throw new Error('auth.errors.accountLocked');
    }

    const candidate = await hashSaltedSecret(input.pin, account.salt);
    if (candidate !== account.secretHash) {
      const nextAttempts = account.failedAttempts + 1;
      const locked = nextAttempts >= MAX_PIN_ATTEMPTS;
      await db.authAccounts.update(account.id, {
        failedAttempts: locked ? 0 : nextAttempts,
        lockedUntil: locked ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null,
        updatedAt: new Date().toISOString(),
      });
      throw new Error(locked ? 'auth.errors.accountLocked' : 'auth.errors.invalidPin');
    }

    await db.authAccounts.update(account.id, {
      failedAttempts: 0,
      lockedUntil: null,
      updatedAt: new Date().toISOString(),
    });

    const businesses = await db.businesses.where('orgId').equals(account.orgId).toArray();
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
      expiresAt: sessionExpiryIso(),
      updatedAt: new Date().toISOString(),
    };
    await db.sessions.put(session);
    return session;
  },

  async completeOnboarding(input: OnboardingInput): Promise<LocalSession> {
    const now = new Date().toISOString();
    const preloaded = getPreloadedCategories(input.businessType);

    await db.transaction(
      'rw',
      [db.organizations, db.businesses, db.categories, db.sessions],
      async () => {
        await db.organizations.update(input.orgId, {
          coinRules: input.coinRules,
          updatedAt: now,
        });
        await db.businesses.update(input.businessId, {
          type: input.businessType,
          upiId: input.upiId.trim() || null,
          updatedAt: now,
        });

        const existingCats = await db.categories
          .where('businessId')
          .equals(input.businessId)
          .count();
        if (existingCats === 0) {
          await db.categories.bulkAdd(
            preloaded.map((name) => ({
              id: generateUuid(),
              businessId: input.businessId,
              name,
              createdAt: now,
              updatedAt: now,
            })),
          );
        }

        await db.sessions.update('current', {
          onboardingCompleted: true,
          updatedAt: now,
        });
      },
    );

    const updated = await db.sessions.get('current');
    if (!updated) throw new Error('auth.errors.noSession');
    return updated;
  },

  async logout(): Promise<void> {
    if (isSupabaseConfigured && supabase && navigator.onLine) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    await db.sessions.delete('current');
  },
};
