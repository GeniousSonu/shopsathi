import {
  calculateBillTotals,
  calculateLineTotal,
  paiseToRupees,
  type BillCalcResult,
  type LineCalcResult,
  type Paise,
} from './money.js';
import {
  calculateCoinDiscountPaise,
  calculateEarnedCoins,
  calculateMaxRedeemableCoins,
  type CoinRules,
} from './coins.js';
import {
  canApplyDiscountPercent,
  hasPermission,
  type MembershipAuthContext,
} from './permissions.js';

export interface CartLineInput {
  variantId: string;
  name: string;
  barcode: string;
  size?: string;
  color?: string;
  mrpPaise: Paise;
  unitPricePaise: Paise;
  minPricePaise: Paise;
  costPaise?: Paise;
  qty: number;
  discountPaise: Paise;
}

export interface ComputedCartLine extends CartLineInput {
  calc: LineCalcResult;
  belowMinPrice: boolean;
}

export interface CalculateBillInput {
  lines: CartLineInput[];
  billDiscountPaise?: Paise;
  billDiscountPercent?: number;
  customerCoinBalance?: number;
  requestedRedeemCoins?: number;
  coinRules: CoinRules;
  roundOffEnabled: boolean;
  membership: MembershipAuthContext;
}

export interface CalculateBillOutput {
  lines: ComputedCartLine[];
  totals: BillCalcResult;
  redeemableMaxCoins: number;
  redeemedCoins: number;
  earnedCoins: number;
  effectiveDiscountPercent: number;
  needsApproval: boolean;
  approvalReason: 'discount_limit' | 'below_min_price' | null;
}

export function calculateBill(input: CalculateBillInput): CalculateBillOutput {
  const computedLines: ComputedCartLine[] = input.lines.map((line) => {
    const calc = calculateLineTotal({
      unitPricePaise: line.unitPricePaise,
      qty: line.qty,
      discountPaise: line.discountPaise,
    });
    const effectiveUnit =
      line.qty > 0 ? Math.floor(calc.lineTotalPaise / line.qty) : line.unitPricePaise;
    const belowMinPrice = effectiveUnit < line.minPricePaise;
    return {
      ...line,
      calc,
      belowMinPrice,
    };
  });

  const preCoinTotals = calculateBillTotals({
    lines: computedLines.map((l) => l.calc),
    billDiscountPaise: input.billDiscountPaise,
    billDiscountPercent: input.billDiscountPercent,
    coinDiscountPaise: 0,
    roundOffEnabled: false,
  });

  const redeemableMaxCoins = calculateMaxRedeemableCoins({
    customerBalance: input.customerCoinBalance ?? 0,
    billPayableBeforeCoinsPaise: preCoinTotals.totalPaise,
    rules: input.coinRules,
  });

  const requested = Math.max(0, Math.floor(input.requestedRedeemCoins ?? 0));
  const redeemedCoins = Math.min(requested, redeemableMaxCoins);
  const coinDiscountPaise = calculateCoinDiscountPaise(
    redeemedCoins,
    input.coinRules.coinValuePaise,
  );

  const totals = calculateBillTotals({
    lines: computedLines.map((l) => l.calc),
    billDiscountPaise: input.billDiscountPaise,
    billDiscountPercent: input.billDiscountPercent,
    coinDiscountPaise,
    roundOffEnabled: input.roundOffEnabled,
  });

  const earnedCoins = calculateEarnedCoins({
    amountPaidPaise: totals.totalPaise,
    rules: input.coinRules,
  });

  const totalNonCoinDiscount = totals.itemDiscountPaise + totals.billDiscountPaise;
  const effectiveDiscountPercent =
    totals.subtotalPaise > 0
      ? Math.round((totalNonCoinDiscount * 10000) / totals.subtotalPaise) / 100
      : 0;

  const anyBelowMin = computedLines.some((l) => l.belowMinPrice);
  const needsBelowMinApproval =
    anyBelowMin && !hasPermission(input.membership, 'can_sell_below_min_price');
  const needsDiscountApproval = !canApplyDiscountPercent(
    input.membership,
    effectiveDiscountPercent,
  );

  let approvalReason: CalculateBillOutput['approvalReason'] = null;
  if (needsBelowMinApproval) approvalReason = 'below_min_price';
  else if (needsDiscountApproval) approvalReason = 'discount_limit';

  return {
    lines: computedLines,
    totals,
    redeemableMaxCoins,
    redeemedCoins,
    earnedCoins,
    effectiveDiscountPercent,
    needsApproval: approvalReason !== null,
    approvalReason,
  };
}

export interface PaymentEntryInput {
  method: 'cash' | 'upi' | 'credit';
  amountPaise: Paise;
  reference?: string;
}

export function validatePaymentsTotal(
  payments: readonly PaymentEntryInput[],
  billTotalPaise: Paise,
): boolean {
  let sum = 0;
  for (const p of payments) {
    if (!Number.isSafeInteger(p.amountPaise) || p.amountPaise < 0) return false;
    sum += p.amountPaise;
  }
  return sum === billTotalPaise;
}

export function buildUpiUri(params: {
  upiId: string;
  shopName: string;
  amountPaise: Paise;
  billNo: string;
}): string {
  const amount = paiseToRupees(params.amountPaise).toFixed(2);
  const query = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.shopName.trim(),
    am: amount,
    tn: params.billNo,
    cu: 'INR',
  });
  return `upi://pay?${query.toString()}`;
}

/**
 * Cash amounts a customer is likely to hand over for a bill (paise), smallest first:
 * the exact total, then the next round amounts in common Indian notes (10/50/100/500).
 * Used for one-tap "cash received" chips at the counter. Max 4 values.
 */
export function suggestCashTendered(totalPaise: Paise): Paise[] {
  if (!Number.isSafeInteger(totalPaise) || totalPaise <= 0) return [];
  const rupees = Math.ceil(totalPaise / 100);
  const up = (step: number) => Math.ceil(rupees / step) * step;
  const next500 = up(500);
  const candidates = [up(10), up(50), up(100), next500, next500 + 500].map((r) => r * 100);
  const above = [...new Set(candidates.filter((p) => p > totalPaise))].sort((a, b) => a - b);
  return [totalPaise, ...above.slice(0, 3)];
}
