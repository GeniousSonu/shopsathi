import { beforeEach, describe, expect, it } from 'vitest';
import { calculateBill, DEFAULT_COIN_RULES, ROLE_PRESETS } from '@shopsathi/shared';
import { db } from '../../lib/db';
import { billRepo } from './billRepo';
import { catalogRepo } from './catalogRepo';
import { customerRepo } from './customerRepo';
import { returnRepo } from './returnRepo';
import { stockRepo } from './stockRepo';

describe('returnRepo M8 returns and voids', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('reverses stock and coins cleanly on void without deleting records', async () => {
    const cust = await customerRepo.upsertCustomer({
      orgId: 'org-1',
      phone: '9876543210',
      name: 'Raju',
      whatsappOk: true,
    });
    const { variant } = await catalogRepo.saveProductAndVariant({
      businessId: 'biz-1',
      userId: 'u-1',
      categoryId: null,
      name: 'Shoe',
      brand: 'Bata',
      imageDataUrl: null,
      quickSell: false,
      sku: 'S1',
      barcode: '8901112223334',
      size: '8',
      color: 'Black',
      mrpPaise: 60000,
      pricePaise: 60000,
      minPricePaise: 50000,
      costPaise: 30000,
      reorderLevel: 2,
      openingStock: 5,
    });

    const calc = calculateBill({
      lines: [
        {
          variantId: variant.id,
          name: 'Shoe',
          barcode: variant.barcode,
          mrpPaise: 60000,
          unitPricePaise: 60000,
          minPricePaise: 50000,
          qty: 1,
          discountPaise: 0,
        },
      ],
      customerCoinBalance: 0,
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
      customerId: cust.id,
      billCalc: calc,
      payments: [{ method: 'cash', amountPaise: 60000 }],
      approvedBy: null,
    });

    expect(await stockRepo.getVariantOnHand(variant.id)).toBe(4);
    expect((await customerRepo.getCustomerSummary('org-1', cust.id))?.coinSummary.balance).toBe(10);

    await returnRepo.voidBill({
      orgId: 'org-1',
      businessId: 'biz-1',
      billId: bundle.bill.id,
      reason: 'Customer cancelled',
      userId: 'u-1',
    });

    // Stock and coins restored, bill still exists with status='void'
    expect(await stockRepo.getVariantOnHand(variant.id)).toBe(5);
    expect((await customerRepo.getCustomerSummary('org-1', cust.id))?.coinSummary.balance).toBe(0);
    const voided = await db.bills.get(bundle.bill.id);
    expect(voided?.status).toBe('void');
  });
});

