import { describe, expect, it } from 'vitest';
import {
  assertIntegerPaise,
  calculateBillTotals,
  calculateLineTotal,
  formatINR,
  paiseToRupees,
  roundToNearestRupee,
  rupeesToPaise,
} from './money.js';

describe('money utilities', () => {
  it('converts rupees strings and numbers to exact integer paise', () => {
    expect(rupeesToPaise('600')).toBe(60000);
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(rupeesToPaise('0.1')).toBe(10);
    expect(rupeesToPaise('-12.50')).toBe(-1250);
    expect(rupeesToPaise('-0.00')).toBe(0);
  });

  it('rejects invalid rupee inputs and non-integer paise', () => {
    expect(() => rupeesToPaise('12.345')).toThrow(RangeError);
    expect(() => rupeesToPaise('abc')).toThrow(RangeError);
    expect(() => assertIntegerPaise(10.5)).toThrow(RangeError);
    expect(paiseToRupees(1250)).toBe(12.5);
  });

  it('formats Indian currency grouping', () => {
    expect(formatINR(12345600, { locale: 'en' })).toContain('1,23,456');
    expect(formatINR(60000, { locale: 'en' })).toBe('₹600');
    expect(formatINR(60050, { locale: 'en' })).toBe('₹600.50');
  });

  it('rounds to nearest rupee and reports round-off delta', () => {
    expect(roundToNearestRupee(10000)).toEqual({ roundedPaise: 10000, roundOffPaise: 0 });
    expect(roundToNearestRupee(10049)).toEqual({ roundedPaise: 10000, roundOffPaise: -49 });
    expect(roundToNearestRupee(10050)).toEqual({ roundedPaise: 10100, roundOffPaise: 50 });
  });

  it('calculates line totals with amount or percent discount', () => {
    expect(calculateLineTotal({ unitPricePaise: 50000, qty: 2, discountPaise: 5000 })).toEqual({
      subtotalPaise: 100000,
      discountPaise: 5000,
      lineTotalPaise: 95000,
    });

    expect(calculateLineTotal({ unitPricePaise: 50000, qty: 2, discountPercent: 10 })).toEqual({
      subtotalPaise: 100000,
      discountPaise: 10000,
      lineTotalPaise: 90000,
    });

    // Clamps discount to subtotal
    expect(calculateLineTotal({ unitPricePaise: 10000, qty: 1, discountPaise: 50000 })).toEqual({
      subtotalPaise: 10000,
      discountPaise: 10000,
      lineTotalPaise: 0,
    });
  });

  it('calculates bill totals with item discounts, bill discount, coin discount, and round off', () => {
    const line1 = calculateLineTotal({ unitPricePaise: 60000, qty: 1 });
    const line2 = calculateLineTotal({ unitPricePaise: 25040, qty: 1, discountPaise: 5000 });
    const bill = calculateBillTotals({
      lines: [line1, line2],
      billDiscountPaise: 1000,
      coinDiscountPaise: 5000,
      roundOffEnabled: true,
    });

    expect(bill.subtotalPaise).toBe(85040);
    expect(bill.itemDiscountPaise).toBe(5000);
    expect(bill.billDiscountPaise).toBe(1000);
    expect(bill.coinDiscountPaise).toBe(5000);
    expect(bill.preRoundTotalPaise).toBe(74040);
    expect(bill.roundOffPaise).toBe(-40);
    expect(bill.totalPaise).toBe(74000);
  });
});
