import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../lib/db';
import { categoryRepo } from './categoryRepo';

describe('categoryRepo', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('creates, renames, reorders, copies, and soft-deletes categories with product migration', async () => {
    const biz1 = 'biz-1';
    const biz2 = 'biz-2';

    const c1 = await categoryRepo.createCategory(biz1, 'Sandals');
    const c2 = await categoryRepo.createCategory(biz1, 'पुरुष');
    await expect(categoryRepo.createCategory(biz1, '  sandals  ')).rejects.toThrow(
      'categories.errors.duplicate',
    );

    await categoryRepo.reorderCategory(biz1, c2.id, 'up');
    let list = await categoryRepo.listCategories(biz1);
    expect(list.map((c) => c.id)).toEqual([c2.id, c1.id]);

    await categoryRepo.renameCategory(c1.id, 'Slippers');
    list = await categoryRepo.listCategories(biz1);
    expect(list.find((c) => c.id === c1.id)?.name).toBe('Slippers');

    // Attach a product to c1, then delete c1 moving products to c2
    const now = new Date().toISOString();
    await db.products.put({
      id: 'prod-1',
      businessId: biz1,
      categoryId: c1.id,
      name: 'Comfort Flip Flop',
      brand: 'Paragon',
      imageDataUrl: null,
      imageId: null,
      quickSell: false,
      active: true,
      createdAt: now,
      updatedAt: now,
    });

    await categoryRepo.deleteCategory(c1.id, c2.id);
    list = await categoryRepo.listCategories(biz1);
    expect(list.map((c) => c.id)).toEqual([c2.id]);
    const moved = await db.products.get('prod-1');
    expect(moved?.categoryId).toBe(c2.id);

    const copiedCount = await categoryRepo.copyCategoriesFromBusiness(biz1, biz2);
    expect(copiedCount).toBe(1);
    const list2 = await categoryRepo.listCategories(biz2);
    expect(list2.map((c) => c.name)).toEqual(['पुरुष']);
  });
});

