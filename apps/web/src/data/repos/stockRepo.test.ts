import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../lib/db';
import { catalogRepo } from './catalogRepo';
import { stockRepo } from './stockRepo';

describe('stockRepo M4', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('derives on-hand strictly as sum of movements across purchase, damage, count, and CSV', async () => {
    const bizId = 'biz-1';
    const { variant } = await catalogRepo.saveProductAndVariant({
      businessId: bizId,
      userId: 'u-1',
      categoryId: null,
      name: 'Campus Runner',
      brand: 'Campus',
      imageDataUrl: null,
      quickSell: false,
      sku: 'CAM-9',
      barcode: '8909999999991',
      size: '9',
      color: 'Blue',
      mrpPaise: 120000,
      pricePaise: 99900,
      minPricePaise: 80000,
      costPaise: 60000,
      reorderLevel: 5,
      openingStock: 10,
    });

    expect(await stockRepo.getVariantOnHand(variant.id)).toBe(10);

    // Purchase +5
    await stockRepo.recordMovement({
      businessId: bizId,
      variantId: variant.id,
      qtyDelta: 5,
      reason: 'purchase',
      userId: 'u-1',
    });
    expect(await stockRepo.getVariantOnHand(variant.id)).toBe(15);

    // Damage -2
    await stockRepo.recordMovement({
      businessId: bizId,
      variantId: variant.id,
      qtyDelta: -2,
      reason: 'damage',
      note: 'Water damage',
      userId: 'u-1',
    });
    expect(await stockRepo.getVariantOnHand(variant.id)).toBe(13);

    // Stock count finds 11 instead of 13 -> delta -2
    const applied = await stockRepo.applyStockCount(bizId, 'u-1', [
      { variantId: variant.id, expectedQty: 13, countedQty: 11 },
    ]);
    expect(applied).toBe(1);
    expect(await stockRepo.getVariantOnHand(variant.id)).toBe(11);

    // CSV import +4
    const csvRes = await stockRepo.importOpeningStockCsv(
      bizId,
      'u-1',
      'barcode,qty,note\n8909999999991,4,Restock\nUNKNOWN,5,Skip',
    );
    expect(csvRes.applied).toBe(1);
    expect(csvRes.skipped).toBe(1);
    expect(await stockRepo.getVariantOnHand(variant.id)).toBe(15);
  });
});

