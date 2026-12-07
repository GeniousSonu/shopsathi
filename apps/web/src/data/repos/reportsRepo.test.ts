import { beforeEach, describe, expect, it } from 'vitest';
import { calculateBill, DEFAULT_COIN_RULES, ROLE_PRESETS } from '@shopsathi/shared';
import { db } from '../../lib/db';
import { authRepo } from './authRepo';
import { billRepo } from './billRepo';
import { catalogRepo } from './catalogRepo';
import { reportsRepo } from './reportsRepo';

describe('reportsRepo M11', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('reconciles report totals with raw bills and hides profit when unpermitted', async () => {
    const signup = await authRepo.ownerSignUp({
      shopName: 'Report Shop',
      ownerName: 'Uncle',
      username: 'uncle_rep',
      password: 'password123',
      language: 'en',
    });

    const { variant } = await catalogRepo.saveProductAndVariant({
      businessId: signup.session.activeBusinessId,
      userId: signup.session.userId,
      categoryId: null,
      name: 'Shoe X',
      brand: 'Bata',
      imageDataUrl: null,
      quickSell: false,
      sku: 'SX1',
      barcode: '999000111',
      size: '8',
      color: 'Brown',
      mrpPaise: 70000,
      pricePaise: 60000,
      minPricePaise: 50000,
      costPaise: 35000,
      reorderLevel: 5,
      openingStock: 10,
    });

    const calc = calculateBill({
      lines: [
        {
          variantId: variant.id,
          name: 'Shoe X',
          barcode: variant.barcode,
          mrpPaise: 70000,
          unitPricePaise: 60000,
          minPricePaise: 50000,
          costPaise: 35000,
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

    await billRepo.completeBillAtomic({
      orgId: signup.session.orgId,
      businessId: signup.session.activeBusinessId,
      businessCode: signup.shopCode,
      userId: signup.session.userId,
      customerId: null,
      billCalc: calc,
      payments: [
        { method: 'cash', amountPaise: 70000 },
        { method: 'upi', amountPaise: 50000 },
      ],
      approvedBy: null,
    });

    const ownerReport = await reportsRepo.computeReport({
      orgId: signup.session.orgId,
      businessId: signup.session.activeBusinessId,
      days: 1,
      canViewProfit: true,
    });
    expect(ownerReport.totalSalesPaise).toBe(120000);
    expect(ownerReport.cashPaise).toBe(70000);
    expect(ownerReport.upiPaise).toBe(50000);
    expect(ownerReport.profitPaise).toBe(50000); // 120000 - 2*35000
    expect(ownerReport.topItems[0]?.qty).toBe(2);

    const noProfitReport = await reportsRepo.computeReport({
      orgId: signup.session.orgId,
      businessId: signup.session.activeBusinessId,
      days: 1,
      canViewProfit: false,
    });
    expect(noProfitReport.profitPaise).toBeNull();

    const csv = await reportsRepo.buildSalesCsv(signup.session.activeBusinessId);
    expect(csv).toContain('1200.00');
  });
});

