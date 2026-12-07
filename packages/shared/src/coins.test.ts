import { describe, expect, it } from 'vitest';
import {
  calculateCoinDiscountPaise,
  calculateEarnedCoins,
  calculateMaxRedeemableCoins,
  calculateReversalCoins,
  computeCoinBalance,
  DEFAULT_COIN_RULES,
} from './coins.js';
import { IndianPhoneSchema } from './schemas.js';

describe('loyalty coin utilities', () => {
  it('matches the PRD 8.9 worked example', () => {
    // Bill 1: shoe ₹600, no discount, redeem 0 -> pays ₹600 -> earns 10 coins
    const bill1Earned = calculateEarnedCoins({
      amountPaidPaise: 60000,
      rules: DEFAULT_COIN_RULES,
    });
    expect(bill1Earned).toBe(10);

    // Bill 2: ₹800, redeems 50 coins -> coin discount ₹50 -> pays ₹750 -> earns floor(750/60) = 12 coins
    const maxRedeem = calculateMaxRedeemableCoins({
      customerBalance: 100,
      billPayableBeforeCoinsPaise: 80000,
      rules: DEFAULT_COIN_RULES,
    });
    expect(maxRedeem).toBe(50);

    const coinDiscount = calculateCoinDiscountPaise(50, DEFAULT_COIN_RULES.coinValuePaise);
    expect(coinDiscount).toBe(5000);

    const paidPaise = 80000 - coinDiscount;
    expect(paidPaise).toBe(75000);

    const bill2Earned = calculateEarnedCoins({
      amountPaidPaise: paidPaise,
      rules: DEFAULT_COIN_RULES,
    });
    expect(bill2Earned).toBe(12);
  });

  it('caps redeemable coins by balance, bill total, and maxRedeemCoins', () => {
    // Capped by balance
    expect(
      calculateMaxRedeemableCoins({
        customerBalance: 12,
        billPayableBeforeCoinsPaise: 80000,
        rules: DEFAULT_COIN_RULES,
      }),
    ).toBe(12);

    // Capped by bill total (₹25.50 -> max 25 coins at ₹1/coin)
    expect(
      calculateMaxRedeemableCoins({
        customerBalance: 100,
        billPayableBeforeCoinsPaise: 2550,
        rules: DEFAULT_COIN_RULES,
      }),
    ).toBe(25);

    // Negative balance (offline overdraft) -> 0 redeemable
    expect(
      calculateMaxRedeemableCoins({
        customerBalance: -5,
        billPayableBeforeCoinsPaise: 50000,
        rules: DEFAULT_COIN_RULES,
      }),
    ).toBe(0);
  });

  it('computes ledger balance and flags overdraft', () => {
    expect(computeCoinBalance([{ coins: 10 }, { coins: 12 }, { coins: -5 }])).toEqual({
      balance: 17,
      isOverdraft: false,
    });

    expect(computeCoinBalance([{ coins: 10 }, { coins: -25 }])).toEqual({
      balance: -15,
      isOverdraft: true,
    });
  });

  it('computes reversal deltas for returned or voided bills', () => {
    expect(calculateReversalCoins({ earnedCoinsOnBill: 12, redeemedCoinsOnBill: 50 })).toEqual({
      reverseEarnedDelta: -12,
      restoreRedeemedDelta: 50,
      netDelta: 38,
    });
  });
});

describe('IndianPhoneSchema', () => {
  it('normalizes valid Indian mobile numbers to +91', () => {
    expect(IndianPhoneSchema.parse('9876543210')).toBe('+919876543210');
    expect(IndianPhoneSchema.parse('+91 98765-43210')).toBe('+919876543210');
    expect(IndianPhoneSchema.parse('09876543210')).toBe('+919876543210');
  });

  it('rejects invalid phone numbers', () => {
    expect(() => IndianPhoneSchema.parse('5123456789')).toThrow();
    expect(() => IndianPhoneSchema.parse('12345')).toThrow();
  });
});
