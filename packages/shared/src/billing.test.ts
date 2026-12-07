import { describe, expect, it } from 'vitest';
import { buildUpiUri, calculateBill, validatePaymentsTotal } from './billing.js';
import { DEFAULT_COIN_RULES } from './coins.js';
import { ROLE_PRESETS } from './permissions.js';

describe('billing domain', () => {
  it('computes totals, coins, and detects cashier discount approval & min-price breach', () => {
    const cashier = {
      role: 'cashier' as const,
      active: true,
      permissions: ROLE_PRESETS.cashier,
      maxDiscountPercent: 10,
    };

    // 20% discount exceeds cashier 10% limit -> needsApproval
    const res = calculateBill({
      lines: [
        {
          variantId: 'v1',
          name: 'Shoe',
          barcode: '123',
          mrpPaise: 100000,
          unitPricePaise: 100000,
          minPricePaise: 70000,
          qty: 1,
          discountPaise: 20000,
        },
      ],
      coinRules: DEFAULT_COIN_RULES,
      roundOffEnabled: true,
      membership: cashier,
    });

    expect(res.totals.totalPaise).toBe(80000);
    expect(res.effectiveDiscountPercent).toBe(20);
    expect(res.needsApproval).toBe(true);
    expect(res.approvalReason).toBe('discount_limit');
    expect(res.earnedCoins).toBe(13); // floor(800 / 60) = 13

    // Below min price -> below_min_price
    const minRes = calculateBill({
      lines: [
        {
          variantId: 'v1',
          name: 'Shoe',
          barcode: '123',
          mrpPaise: 100000,
          unitPricePaise: 100000,
          minPricePaise: 95000,
          qty: 1,
          discountPaise: 6000,
        },
      ],
      coinRules: DEFAULT_COIN_RULES,
      roundOffEnabled: true,
      membership: cashier,
    });
    expect(minRes.needsApproval).toBe(true);
    expect(minRes.approvalReason).toBe('below_min_price');
  });

  it('validates payment reconciliation and builds UPI URI', () => {
    expect(
      validatePaymentsTotal(
        [
          { method: 'cash', amountPaise: 50000 },
          { method: 'upi', amountPaise: 25000 },
        ],
        75000,
      ),
    ).toBe(true);
    expect(validatePaymentsTotal([{ method: 'cash', amountPaise: 70000 }], 75000)).toBe(false);

    const uri = buildUpiUri({
      upiId: 'uncle@upi',
      shopName: 'Uncle Shoes',
      amountPaise: 75000,
      billNo: 'SHO-D1-000001',
    });
    expect(uri).toContain('upi://pay?');
    expect(uri).toContain('pa=uncle%40upi');
    expect(uri).toContain('am=750.00');
  });
});

