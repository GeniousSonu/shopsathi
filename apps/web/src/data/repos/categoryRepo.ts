import {
  MAX_CATEGORIES_PER_BUSINESS,
  MAX_CATEGORY_NAME_LENGTH,
  generateUuidV7,
  normalizeCategoryName,
} from '@tillivo/shared';
import { db, type LocalCategory } from '../../lib/db';
import { enqueueOutbox } from '../sync/syncEngine';

export interface CategoryWithCount extends LocalCategory {
  productCount: number;
}

export const categoryRepo = {
  async listCategories(businessId: string): Promise<CategoryWithCount[]> {
    const [allCats, products] = await Promise.all([
      db.categories.where('businessId').equals(businessId).toArray(),
      db.products.where('businessId').equals(businessId).toArray(),
    ]);

    const counts = new Map<string, number>();
    for (const p of products) {
      if (p.categoryId && p.active) {
        counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
      }
    }

    return allCats
      .filter((c) => !c.deletedAt)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name))
      .map((c) => ({ ...c, productCount: counts.get(c.id) ?? 0 }));
  },

  async createCategory(businessId: string, rawName: string): Promise<LocalCategory> {
    const clean = rawName.trim().replace(/\s+/g, ' ');
    if (!clean) throw new Error('categories.errors.emptyName');
    if (clean.length > MAX_CATEGORY_NAME_LENGTH) throw new Error('categories.errors.tooLong');

    const existing = (await db.categories.where('businessId').equals(businessId).toArray()).filter(
      (c) => !c.deletedAt,
    );
    if (existing.length >= MAX_CATEGORIES_PER_BUSINESS) {
      throw new Error('categories.errors.limitReached');
    }

    const norm = normalizeCategoryName(clean);
    if (existing.some((c) => normalizeCategoryName(c.name) === norm)) {
      throw new Error('categories.errors.duplicate');
    }

    const maxOrder = existing.reduce((m, c) => Math.max(m, c.sortOrder ?? 0), 0);
    const now = new Date().toISOString();
    const cat: LocalCategory = {
      id: generateUuidV7(),
      businessId,
      name: clean,
      sortOrder: maxOrder + 10,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await db.transaction('rw', [db.categories, db.outbox], async () => {
      await db.categories.put(cat);
      await enqueueOutbox(
        db,
        'categories',
        'upsert',
        cat.id,
        cat as unknown as Record<string, unknown>,
      );
    });

    return cat;
  },

  async renameCategory(categoryId: string, rawName: string): Promise<LocalCategory> {
    const existing = await db.categories.get(categoryId);
    if (!existing || existing.deletedAt) throw new Error('categories.errors.notFound');

    const clean = rawName.trim().replace(/\s+/g, ' ');
    if (!clean) throw new Error('categories.errors.emptyName');
    if (clean.length > MAX_CATEGORY_NAME_LENGTH) throw new Error('categories.errors.tooLong');

    const norm = normalizeCategoryName(clean);
    const siblings = (
      await db.categories.where('businessId').equals(existing.businessId).toArray()
    ).filter((c) => !c.deletedAt && c.id !== categoryId);

    if (siblings.some((c) => normalizeCategoryName(c.name) === norm)) {
      throw new Error('categories.errors.duplicate');
    }

    const updated: LocalCategory = {
      ...existing,
      name: clean,
      updatedAt: new Date().toISOString(),
    };

    await db.transaction('rw', [db.categories, db.outbox], async () => {
      await db.categories.put(updated);
      await enqueueOutbox(
        db,
        'categories',
        'upsert',
        updated.id,
        updated as unknown as Record<string, unknown>,
      );
    });

    return updated;
  },

  async reorderCategory(
    businessId: string,
    categoryId: string,
    direction: 'up' | 'down',
  ): Promise<void> {
    const list = await this.listCategories(businessId);
    const idx = list.findIndex((c) => c.id === categoryId);
    if (idx < 0) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= list.length) return;

    const now = new Date().toISOString();
    const a = list[idx]!;
    const b = list[swapIdx]!;
    const aOrder = a.sortOrder ?? (idx + 1) * 10;
    const bOrder = b.sortOrder ?? (swapIdx + 1) * 10;

    const updatedA: LocalCategory = {
      id: a.id,
      businessId: a.businessId,
      name: a.name,
      sortOrder: bOrder === aOrder ? (direction === 'up' ? aOrder - 1 : aOrder + 1) : bOrder,
      deletedAt: a.deletedAt ?? null,
      createdAt: a.createdAt,
      updatedAt: now,
    };
    const updatedB: LocalCategory = {
      id: b.id,
      businessId: b.businessId,
      name: b.name,
      sortOrder: aOrder,
      deletedAt: b.deletedAt ?? null,
      createdAt: b.createdAt,
      updatedAt: now,
    };

    await db.transaction('rw', [db.categories, db.outbox], async () => {
      await db.categories.put(updatedA);
      await db.categories.put(updatedB);
      await enqueueOutbox(
        db,
        'categories',
        'upsert',
        updatedA.id,
        updatedA as unknown as Record<string, unknown>,
      );
      await enqueueOutbox(
        db,
        'categories',
        'upsert',
        updatedB.id,
        updatedB as unknown as Record<string, unknown>,
      );
    });
  },

  async deleteCategory(categoryId: string, moveToCategoryId: string | null): Promise<void> {
    const existing = await db.categories.get(categoryId);
    if (!existing || existing.deletedAt) return;

    const now = new Date().toISOString();
    const softDeleted: LocalCategory = {
      ...existing,
      deletedAt: now,
      updatedAt: now,
    };

    const affectedProducts = await db.products
      .where('businessId')
      .equals(existing.businessId)
      .filter((p) => p.categoryId === categoryId)
      .toArray();

    await db.transaction('rw', [db.categories, db.products, db.outbox], async () => {
      await db.categories.put(softDeleted);
      await enqueueOutbox(
        db,
        'categories',
        'upsert',
        softDeleted.id,
        softDeleted as unknown as Record<string, unknown>,
      );

      for (const prod of affectedProducts) {
        const updatedProd = {
          ...prod,
          categoryId: moveToCategoryId || null,
          updatedAt: now,
        };
        await db.products.put(updatedProd);
        await enqueueOutbox(
          db,
          'products',
          'upsert',
          updatedProd.id,
          updatedProd as unknown as Record<string, unknown>,
        );
      }
    });
  },

  async copyCategoriesFromBusiness(
    fromBusinessId: string,
    toBusinessId: string,
  ): Promise<number> {
    const [source, target] = await Promise.all([
      this.listCategories(fromBusinessId),
      this.listCategories(toBusinessId),
    ]);
    const targetNorms = new Set(target.map((c) => normalizeCategoryName(c.name)));
    let maxOrder = target.reduce((m, c) => Math.max(m, c.sortOrder ?? 0), 0);
    const now = new Date().toISOString();
    const toCreate: LocalCategory[] = [];

    for (const src of source) {
      if (target.length + toCreate.length >= MAX_CATEGORIES_PER_BUSINESS) break;
      const norm = normalizeCategoryName(src.name);
      if (targetNorms.has(norm)) continue;
      targetNorms.add(norm);
      maxOrder += 10;
      toCreate.push({
        id: generateUuidV7(),
        businessId: toBusinessId,
        name: src.name,
        sortOrder: maxOrder,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    }

    if (toCreate.length === 0) return 0;

    await db.transaction('rw', [db.categories, db.outbox], async () => {
      for (const cat of toCreate) {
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

    return toCreate.length;
  },
};

