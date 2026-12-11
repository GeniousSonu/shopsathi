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

describe('catalogRepo delete frees the barcode (M19)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  const input = (name: string) => ({
    businessId: 'biz-1',
    userId: 'u-1',
    categoryId: null,
    name,
    brand: '',
    imageDataUrl: null,
    quickSell: false,
    sku: '',
    barcode: '8901234567890',
    size: '',
    color: '',
    mrpPaise: 50000,
    pricePaise: 50000,
    minPricePaise: 0,
    costPaise: 0,
    reorderLevel: 5,
    openingStock: 3,
  });

  it('keeps the deleted item for history, reuses its barcode, and blocks a clashing restore', async () => {
    const old = await catalogRepo.saveProductAndVariant(input('Old Sandal'));
    await expect(catalogRepo.saveProductAndVariant(input('Twin'))).rejects.toThrow(
      'items.errors.duplicateBarcode',
    );

    await catalogRepo.deleteProduct(old.product.id);
    expect((await db.products.get(old.product.id))?.active).toBe(false);
    expect(await catalogRepo.findVariantByBarcode('biz-1', '8901234567890', true)).toBeNull();
    expect((await catalogRepo.listDeletedProducts('biz-1')).map((d) => d.product.id)).toEqual([
      old.product.id,
    ]);

    const fresh = await catalogRepo.saveProductAndVariant(input('New Sandal'));
    expect(
      (await catalogRepo.findVariantByBarcode('biz-1', '8901234567890', true))?.variant.id,
    ).toBe(fresh.variant.id);
    await expect(catalogRepo.restoreProduct(old.product.id)).rejects.toThrow(
      'items.errors.barcodeTakenOnRestore',
    );

    await catalogRepo.deleteProduct(fresh.product.id);
    await catalogRepo.restoreProduct(old.product.id);
    expect((await db.products.get(old.product.id))?.active).toBe(true);
  });
});
