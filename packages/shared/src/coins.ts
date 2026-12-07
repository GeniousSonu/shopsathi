import { assertIntegerPaise, type Paise } from './money.js';

export interface CoinRules {
  coinName: string;
  earnAmountPaise: Paise;
  earnCoins: number;
  coinValuePaise: Paise;
  maxRedeemCoins: number;
  expiryMonths: number | null;
}

export const DEFAULT_COIN_RULES: CoinRules = {
  coinName: 'Coins',
  earnAmountPaise: 60000, // ₹600
  earnCoins: 10, // 10 coins per ₹600 (1 coin per ₹60)
  coinValuePaise: 100, // 1 coin = ₹1
  maxRedeemCoins: 50,
  expiryMonths: null,
};

export interface MaxRedeemInput {
  customerBalance: number;
  billPayableBeforeCoinsPaise: Paise;
  rules: Pick<CoinRules, 'coinValuePaise' | 'maxRedeemCoins'>;
}

/**
 * Computes the maximum number of coins a customer can redeem on a bill.
 * Bounded by: customer balance (min 0), per-bill cap, and bill total.
 */
export function calculateMaxRedeemableCoins(input: MaxRedeemInput): number {
  if (!Number.isSafeInteger(input.customerBalance)) {
    throw new RangeError('customerBalance must be an integer');
  }
  const payable = assertIntegerPaise(
    input.billPayableBeforeCoinsPaise,
    'billPayableBeforeCoinsPaise',
  );
  const coinValue = assertIntegerPaise(input.rules.coinValuePaise, 'coinValuePaise');

  if (
    input.customerBalance <= 0 ||
    payable <= 0 ||
    coinValue <= 0 ||
    input.rules.maxRedeemCoins <= 0
  ) {
    return 0;
  }

  const maxByBillTotal = Math.floor(payable / coinValue);
  return Math.max(0, Math.min(input.customerBalance, input.rules.maxRedeemCoins, maxByBillTotal));
}

export function calculateCoinDiscountPaise(coinsToRedeem: number, coinValuePaise: Paise): Paise {
  if (!Number.isSafeInteger(coinsToRedeem) || coinsToRedeem < 0) {
    throw new RangeError(`coinsToRedeem must be a non-negative integer, got ${coinsToRedeem}`);
  }
  const value = assertIntegerPaise(coinValuePaise, 'coinValuePaise');
  if (value < 0) {
    throw new RangeError('coinValuePaise cannot be negative');
  }
  return coinsToRedeem * value;
}

export interface EarnCoinsInput {
  amountPaidPaise: Paise;
  rules: Pick<CoinRules, 'earnAmountPaise' | 'earnCoins'>;
}

/**
 * Calculates coins earned on the amount actually paid after discounts and coin redemption.
 * Floors to whole coins.
 */
export function calculateEarnedCoins(input: EarnCoinsInput): number {
  const paid = assertIntegerPaise(input.amountPaidPaise, 'amountPaidPaise');
  const earnAmount = assertIntegerPaise(input.rules.earnAmountPaise, 'earnAmountPaise');

  if (!Number.isSafeInteger(input.rules.earnCoins) || input.rules.earnCoins < 0) {
    throw new RangeError('earnCoins must be a non-negative integer');
  }

  if (paid <= 0 || earnAmount <= 0 || input.rules.earnCoins === 0) {
    return 0;
  }

  return Math.floor((paid * input.rules.earnCoins) / earnAmount);
}

export interface CoinLedgerEntryLike {
  coins: number;
}

export interface CoinBalanceSummary {
  balance: number;
  isOverdraft: boolean;
}

/**
 * Recomputes coin balance from append-only ledger entries.
 * Negative balance is allowed during offline sync and flagged as overdraft (PRD 6.3).
 */
export function computeCoinBalance(entries: readonly CoinLedgerEntryLike[]): CoinBalanceSummary {
  let balance = 0;
  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.coins)) {
      throw new RangeError(`Ledger entry coins must be an integer, got ${entry.coins}`);
    }
    balance += entry.coins;
  }
  return {
    balance,
    isOverdraft: balance < 0,
  };
}

/**
 * Computes reversing coin ledger deltas when a bill is returned or voided.
 * Removes previously earned coins and restores previously redeemed coins.
 */
export function calculateReversalCoins(params: {
  earnedCoinsOnBill: number;
  redeemedCoinsOnBill: number;
}): { reverseEarnedDelta: number; restoreRedeemedDelta: number; netDelta: number } {
  if (!Number.isSafeInteger(params.earnedCoinsOnBill) || params.earnedCoinsOnBill < 0) {
    throw new RangeError('earnedCoinsOnBill must be a non-negative integer');
  }
  if (!Number.isSafeInteger(params.redeemedCoinsOnBill) || params.redeemedCoinsOnBill < 0) {
    throw new RangeError('redeemedCoinsOnBill must be a non-negative integer');
  }
  const reverseEarnedDelta = -params.earnedCoinsOnBill;
  const restoreRedeemedDelta = params.redeemedCoinsOnBill;
  return {
    reverseEarnedDelta,
    restoreRedeemedDelta,
    netDelta: reverseEarnedDelta + restoreRedeemedDelta,
  };
}
