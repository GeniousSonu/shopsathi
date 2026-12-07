import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../lib/db';
import { catalogRepo } from './catalogRepo';

describe('catalogRepo M3', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('blocks duplicate barcodes in the same business and strips costPaise for cashiers', async () => {
    const bizId = 'biz-1';
    const saved = await catalogRepo.saveProductAndVariant({
      businessId: bizId,
      userId: 'u-1',
      categoryId: null,
      name: 'Bata Comfit Sandal',
      brand: 'Bata',
      imageDataUrl: null,
      quickSell: false,
      sku: 'BAT-7',
      barcode: '8901234567890',
      size: '7',
      color: 'Brown',
      mrpPaise: 70000,
      pricePaise: 60000,
      minPricePaise: 50000,
      costPaise: 35000,
      reorderLevel: 5,
      openingStock: 10,
    });

    expect(saved.variant.barcode).toBe('8901234567890');

    // Duplicate barcode blocked
    await expect(
      catalogRepo.saveProductAndVariant({
        businessId: bizId,
        userId: 'u-1',
        categoryId: null,
        name: 'Another Shoe',
        brand: 'Paragon',
        imageDataUrl: null,
        quickSell: false,
        sku: 'PAR-8',
        barcode: '8901234567890',
        size: '8',
        color: 'Black',
        mrpPaise: 50000,
        pricePaise: 45000,
        minPricePaise: 40000,
        costPaise: 25000,
        reorderLevel: 5,
        openingStock: 5,
      }),
    ).rejects.toThrow('items.errors.duplicateBarcode');

    // Cashier lookup omits costPaise
    const cashierView = await catalogRepo.findVariantByBarcode(bizId, '8901234567890', false);
    expect(cashierView?.variant.costPaise).toBeUndefined();
    expect(cashierView?.onHand).toBe(10);

    // Owner lookup includes costPaise
    const ownerView = await catalogRepo.findVariantByBarcode(bizId, '8901234567890', true);
    expect(ownerView?.variant.costPaise).toBe(35000);
  });
});
