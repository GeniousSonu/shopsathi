import Dexie, { type Table } from 'dexie';
import type { BusinessType, CoinRules, RoleName, SupportedLanguage } from '@shopsathi/shared';
import type { PermissionSet } from '@shopsathi/shared';

export interface LocalPreference {
  key: string;
  value: string;
  updatedAt: string;
}

export interface LocalOrganization {
  id: string;
  name: string;
  coinRules: CoinRules;
  isDemo: boolean;
  demoExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalBusiness {
  id: string;
  orgId: string;
  name: string;
  type: BusinessType;
  code: string;
  address: string;
  phone: string;
  gstin: string | null;
  upiId: string | null;
  receiptFooter: string;
  printerPaper: 58 | 80;
  allowNegativeStock: boolean;
  roundOffEnabled: boolean;
  requirePinForRedeem: boolean;
  coinOverride: Partial<CoinRules> | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalCategory {
  id: string;
  businessId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalAuthAccount {
  id: string; // user_id
  orgId: string;
  businessId: string | null;
  shopCode: string;
  username: string;
  displayName: string;
  role: RoleName;
  permissions: Partial<PermissionSet>;
  maxDiscountPercent: number;
  active: boolean;
  salt: string;
  secretHash: string;
  failedAttempts: number;
  lockedUntil: string | null;
  language: SupportedLanguage;
  createdAt: string;
  updatedAt: string;
}

export interface LocalSession {
  key: 'current';
  userId: string;
  orgId: string;
  activeBusinessId: string;
  displayName: string;
  username: string;
  role: RoleName;
  permissions: Partial<PermissionSet>;
  maxDiscountPercent: number;
  onboardingCompleted: boolean;
  expiresAt: string;
  updatedAt: string;
}

/**
 * Local IndexedDB database (source of truth on device per PRD 6.1).
 * M1 adds auth, organization, business, and category tables.
 */
export class ShopSathiDB extends Dexie {
  preferences!: Table<LocalPreference, string>;
  organizations!: Table<LocalOrganization, string>;
  businesses!: Table<LocalBusiness, string>;
  categories!: Table<LocalCategory, string>;
  authAccounts!: Table<LocalAuthAccount, string>;
  sessions!: Table<LocalSession, string>;

  constructor() {
    super('shopsathi_local');
    this.version(1).stores({
      preferences: 'key, updatedAt',
    });
    this.version(2).stores({
      preferences: 'key, updatedAt',
      organizations: 'id, updatedAt',
      businesses: 'id, orgId, code, updatedAt',
      categories: 'id, businessId, name',
      authAccounts: 'id, orgId, [shopCode+username], username',
      sessions: 'key',
    });
  }
}

export const db = new ShopSathiDB();
