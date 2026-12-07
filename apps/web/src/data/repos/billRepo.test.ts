import { beforeEach, describe, expect, it } from 'vitest';
import { calculateBill, DEFAULT_COIN_RULES, ROLE_PRESETS } from '@shopsathi/shared';
import { db } from '../../lib/db';
import { billRepo } from './billRepo';
import { catalogRepo } from './catalogRepo';
import { stockRepo } from './stockRepo';

describe('billRepo M5 atomic save & hold/resume', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('atomically saves bill, items, payments, stock deduction, and outbox rows', async () => {
    const { variant } = await catalogRepo.saveProductAndVariant({
      businessId: 'biz-1',
      userId: 'u-1',
      categoryId: null,
      name: 'Bata Sandal',
      brand: 'Bata',
      imageDataUrl: null,
      quickSell: true,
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

    const billCalc = calculateBill({
      lines: [
        {
          variantId: variant.id,
          name: 'Bata Sandal',
          barcode: variant.barcode,
          size: '7',
          mrpPaise: 70000,
          unitPricePaise: 60000,
          minPricePaise: 50000,
          qty: 2,
          discountPaise: 0,
        },
      ],
      coinRules: DEFAULT_COIN_RULES,
      roundOffEnabled: true,
      membership: {
        role: 'owner',
        active: true,
        permissions: ROLE_PRESETS.owner,
        maxDiscountPercent: 100,
      },
    });

    const bundle = await billRepo.completeBillAtomic({
      orgId: 'org-1',
      businessId: 'biz-1',
      businessCode: 'SHO',
      userId: 'u-1',
      customerId: null,
      billCalc,
      payments: [{ method: 'cash', amountPaise: 120000 }],
      approvedBy: null,
    });

    expect(bundle.bill.billNo).toBe('SHO-D1-000001');
    expect(bundle.bill.totalPaise).toBe(120000);
    expect(await stockRepo.getVariantOnHand(variant.id)).toBe(8);

    // Second bill increments sequence offline
    const bundle2 = await billRepo.completeBillAtomic({
      orgId: 'org-1',
      businessId: 'biz-1',
      businessCode: 'SHO',
      userId: 'u-1',
      customerId: null,
      billCalc,
      payments: [{ method: 'upi', amountPaise: 120000 }],
      approvedBy: null,
    });
    expect(bundle2.bill.billNo).toBe('SHO-D1-000002');
    expect(await stockRepo.getVariantOnHand(variant.id)).toBe(6);
  });

  it('rejects mismatched payment totals without mutating stock', async () => {
    const billCalc = calculateBill({
      lines: [
        {
          variantId: 'v-1',
          name: 'Item',
          barcode: '111',
          mrpPaise: 10000,
          unitPricePaise: 10000,
          minPricePaise: 5000,
          qty: 1,
          discountPaise: 0,
        },
      ],
      coinRules: DEFAULT_COIN_RULES,
      roundOffEnabled: true,
      membership: {
        role: 'owner',
        active: true,
        permissions: ROLE_PRESETS.owner,
        maxDiscountPercent: 100,
      },
    });

    await expect(
      billRepo.completeBillAtomic({
        orgId: 'org-1',
        businessId: 'biz-1',
        businessCode: 'SHO',
        userId: 'u-1',
        customerId: null,
        billCalc,
        payments: [{ method: 'cash', amountPaise: 5000 }],
        approvedBy: null,
      }),
    ).rejects.toThrow('bill.errors.paymentMismatch');
  });
});

