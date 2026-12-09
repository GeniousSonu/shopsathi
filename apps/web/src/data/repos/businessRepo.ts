import {
  generateShopCode,
  generateUuidV7,
  getPreloadedCategories,
  type BusinessType,
  type CoinRules,
} from '@tillivo/shared';
import { db, metaDb, type LocalBusiness, type LocalCategory } from '../../lib/db';
import { enqueueOutbox } from '../sync/syncEngine';
import { saveStoredActiveBusinessId } from './authRepo';

export interface CreateBusinessInput {
  orgId: string;
  name: string;
  type: BusinessType;
  upiId?: string;
  idempotencyKey?: string;
}

const createBusinessIdemCache = new Map<string, LocalBusiness>();

export const businessRepo = {
  async listBusinesses(orgId: string): Promise<LocalBusiness[]> {
    return db.businesses.where('orgId').equals(orgId).sortBy('createdAt');
  },

  async createBusiness(input: CreateBusinessInput): Promise<LocalBusiness> {
    const cleanName = input.name.trim();
    if (cleanName.length < 2) throw new Error('auth.errors.required');

    if (input.idempotencyKey) {
      const cached = createBusinessIdemCache.get(input.idempotencyKey);
      if (cached) return cached;
    }

    const existing = await db.businesses.where('orgId').equals(input.orgId).toArray();
    const normTarget = cleanName.normalize('NFKC').toLowerCase();
    if (existing.some((b) => b.name.trim().normalize('NFKC').toLowerCase() === normTarget)) {
      throw new Error('businesses.errors.duplicateName');
    }

    const now = new Date().toISOString();
    const businessId = generateUuidV7();
    const code = generateShopCode(cleanName, String(Math.floor(10 + Math.random() * 90)));

    const business: LocalBusiness = {
      id: businessId,
      orgId: input.orgId,
      name: cleanName,
      type: input.type,
      code,
      address: '',
      phone: '',
      gstin: null,
      upiId: input.upiId?.trim() || null,
      receiptFooter: '',
      printerPaper: 58,
      allowNegativeStock: true,
      roundOffEnabled: true,
      requirePinForRedeem: false,
      coinOverride: null,
      createdAt: now,
      updatedAt: now,
    };

    const categories: LocalCategory[] = getPreloadedCategories(input.type).map((name) => ({
      id: generateUuidV7(),
      businessId,
      name,
      createdAt: now,
      updatedAt: now,
    }));

    await db.transaction('rw', [db.businesses, db.categories, db.outbox], async () => {
      await db.businesses.put(business);
      await enqueueOutbox(
        db,
        'businesses',
        'upsert',
        business.id,
        business as unknown as Record<string, unknown>,
      );
      for (const cat of categories) {
        await db.categories.put(cat);
        await enqueueOutbox(
          db,
          'categories',
          'upsert',
          cat.id,
          cat as unknown as Record<string, unknown>,
        );
      }
    });

    if (input.idempotencyKey) {
      createBusinessIdemCache.set(input.idempotencyKey, business);
    }
    return business;
  },

  async switchActiveBusiness(businessId: string): Promise<void> {
    const current = await metaDb.sessions.get('current');
    if (current) {
      saveStoredActiveBusinessId(current.userId, businessId);
    }
    await metaDb.sessions.update('current', {
      activeBusinessId: businessId,
      updatedAt: new Date().toISOString(),
    });
  },

  async updateBusinessSettings(
    businessId: string,
    patch: Partial<
      Pick<
        LocalBusiness,
        | 'name'
        | 'address'
        | 'phone'
        | 'gstin'
        | 'upiId'
        | 'receiptFooter'
        | 'printerPaper'
        | 'allowNegativeStock'
        | 'roundOffEnabled'
        | 'requirePinForRedeem'
        | 'redeemVerification'
        | 'verifyCustomerPhone'
      >
    >,
  ): Promise<void> {
    const existing = await db.businesses.get(businessId);
    if (!existing) return;
    const updated: LocalBusiness = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await db.transaction('rw', [db.businesses, db.outbox], async () => {
      await db.businesses.put(updated);
      await enqueueOutbox(
        db,
        'businesses',
        'upsert',
        updated.id,
        updated as unknown as Record<string, unknown>,
      );
    });
  },

  async updateOrgCoinRules(orgId: string, coinRules: CoinRules): Promise<void> {
    await db.organizations.update(orgId, {
      coinRules,
      updatedAt: new Date().toISOString(),
    });
  },
};
