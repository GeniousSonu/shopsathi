import { describe, expect, it } from 'vitest';
import {
  allocateProportionalPaise,
  calculateReturnPreview,
  isOutsideReturnWindow,
} from './returns.js';

describe('returns domain logic', () => {
  it('allocates odd paise using largest-remainder so parts sum exactly', () => {
    const parts = allocateProportionalPaise(100, [1, 1, 1]);
    expect(parts).toEqual([34, 33, 33]);
    expect(parts.reduce((s, p) => s + p, 0)).toBe(100);

    expect(allocateProportionalPaise(0, [10, 20])).toEqual([0, 0]);
    expect(allocateProportionalPaise(500, [300, 700])).toEqual([150, 350]);
  });

  it('computes proportional bill/coin discount allocation and floor coin reversals', () => {
    const res = calculateReturnPreview({
      billSubtotalAfterLineDiscountsPaise: 100000, // ₹1000
      billDiscountPaise: 10000, // ₹100 bill discount
      coinDiscountPaise: 5000, // ₹50 coin discount
      billTotalPaise: 85000, // ₹850 paid
      earnedCoinsOnBill: 14,
      redeemedCoinsOnBill: 50,
      lines: [
        {
          billItemId: 'bi-1',
          variantId: 'v-1',
          soldQty: 2,
          alreadyReturnedQty: 0,
          lineTotalPaise: 60000,
        },
        {
          billItemId: 'bi-2',
          variantId: 'v-2',
          soldQty: 1,
          alreadyReturnedQty: 0,
          lineTotalPaise: 40000,
        },
      ],
      requests: [{ billItemId: 'bi-1', returnQty: 1 }],
    });

    // Net for bi-1 = 60000 - 9000 = 51000; 1 of 2 returned = 25500
    expect(res.refundPaise).toBe(25500);
    expect(res.earnedCoinsReversed).toBe(Math.floor((14 * 25500) / 85000));
    expect(res.redeemedCoinsRestored).toBe(Math.floor((50 * 25500) / 85000));
    expect(res.overReturnDetected).toBe(false);
  });

  it('detects over-return and outside return window', () => {
    const res = calculateReturnPreview({
      billSubtotalAfterLineDiscountsPaise: 50000,
      billDiscountPaise: 0,
      coinDiscountPaise: 0,
      billTotalPaise: 50000,
      earnedCoinsOnBill: 8,
      redeemedCoinsOnBill: 0,
      lines: [
        {
          billItemId: 'bi-1',
          variantId: 'v-1',
          soldQty: 1,
          alreadyReturnedQty: 1,
          lineTotalPaise: 50000,
        },
      ],
      requests: [{ billItemId: 'bi-1', returnQty: 1 }],
    });
    expect(res.overReturnDetected).toBe(true);

    const oldBill = new Date(Date.now() - 35 * 86400_000).toISOString();
    expect(isOutsideReturnWindow(oldBill, Date.now(), 30)).toBe(true);
    expect(isOutsideReturnWindow(new Date().toISOString(), Date.now(), 30)).toBe(false);
  });
});

