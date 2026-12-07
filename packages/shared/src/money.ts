/**
 * Pure money utilities for ShopSathi.
 * All money values are integer paise (₹1 = 100 paise).
 * Floating-point arithmetic is avoided for money calculations.
 */

export type Paise = number;

export function assertIntegerPaise(value: number, label = 'amount'): Paise {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer in paise, got ${value}`);
  }
  return value;
}

/**
 * Converts a rupee string or number (e.g. "123.45" or 123.45) to integer paise
 * using string parsing to avoid IEEE-754 floating-point drift.
 */
export function rupeesToPaise(input: string | number): Paise {
  const raw = typeof input === 'number' ? input.toFixed(2) : input.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) {
    throw new RangeError(`Invalid rupee amount: "${input}"`);
  }
  const negative = raw.startsWith('-');
  const unsigned = negative ? raw.slice(1) : raw;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const paise = Number(wholePart) * 100 + Number(paddedFrac);
  if (!Number.isSafeInteger(paise)) {
    throw new RangeError(`Amount out of safe integer range: "${input}"`);
  }
  return negative ? (paise === 0 ? 0 : -paise) : paise;
}

export function paiseToRupees(paise: Paise): number {
  assertIntegerPaise(paise, 'paise');
  return paise / 100;
}

const LOCALE_MAP: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  bn: 'bn-IN',
  or: 'or-IN',
};

export interface FormatINROptions {
  locale?: string;
  showDecimals?: boolean;
}

/**
 * Formats integer paise in Indian rupee grouping (e.g., ₹1,23,456).
 */
export function formatINR(paise: Paise, options: FormatINROptions = {}): string {
  assertIntegerPaise(paise, 'paise');
  const { locale = 'en', showDecimals } = options;
  const intlLocale = LOCALE_MAP[locale] ?? (locale.includes('-') ? locale : 'en-IN');
  const hasRemainder = paise % 100 !== 0;
  const useDecimals = showDecimals ?? hasRemainder;

  const rupees = paise / 100;
  return new Intl.NumberFormat(intlLocale, {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: useDecimals ? 2 : 0,
    maximumFractionDigits: useDecimals ? 2 : 0,
  }).format(rupees);
}

export interface RoundOffResult {
  roundedPaise: Paise;
  roundOffPaise: Paise;
}

/**
 * Rounds total paise to the nearest ₹1 (100 paise).
 * Half-rupee (50 paise) rounds up for positive totals.
 */
export function roundToNearestRupee(paise: Paise): RoundOffResult {
  assertIntegerPaise(paise, 'paise');
  const roundedPaise = Math.round(paise / 100) * 100;
  const roundOffPaise = roundedPaise - paise;
  return {
    roundedPaise: roundedPaise === 0 ? 0 : roundedPaise,
    roundOffPaise: roundOffPaise === 0 ? 0 : roundOffPaise,
  };
}

export interface LineCalcInput {
  unitPricePaise: Paise;
  qty: number;
  discountPaise?: Paise;
  discountPercent?: number;
}

export interface LineCalcResult {
  subtotalPaise: Paise;
  discountPaise: Paise;
  lineTotalPaise: Paise;
}

export function calculateLineTotal(input: LineCalcInput): LineCalcResult {
  const unitPricePaise = assertIntegerPaise(input.unitPricePaise, 'unitPricePaise');
  if (unitPricePaise < 0) {
    throw new RangeError('unitPricePaise cannot be negative');
  }
  if (!Number.isSafeInteger(input.qty) || input.qty < 0) {
    throw new RangeError(`qty must be a non-negative integer, got ${input.qty}`);
  }

  const subtotalPaise = unitPricePaise * input.qty;
  let discountPaise = 0;

  if (input.discountPaise !== undefined) {
    discountPaise = assertIntegerPaise(input.discountPaise, 'discountPaise');
  } else if (input.discountPercent !== undefined) {
    if (
      !Number.isFinite(input.discountPercent) ||
      input.discountPercent < 0 ||
      input.discountPercent > 100
    ) {
      throw new RangeError(
        `discountPercent must be between 0 and 100, got ${input.discountPercent}`,
      );
    }
    // Convert percent to basis points (integer) to avoid float multiplication on money
    const basisPoints = Math.round(input.discountPercent * 100);
    discountPaise = Math.round((subtotalPaise * basisPoints) / 10000);
  }

  const clampedDiscount = Math.max(0, Math.min(subtotalPaise, discountPaise));
  return {
    subtotalPaise,
    discountPaise: clampedDiscount,
    lineTotalPaise: subtotalPaise - clampedDiscount,
  };
}

export interface BillCalcInput {
  lines: LineCalcResult[];
  billDiscountPaise?: Paise;
  billDiscountPercent?: number;
  coinDiscountPaise?: Paise;
  roundOffEnabled?: boolean;
}

export interface BillCalcResult {
  subtotalPaise: Paise;
  itemDiscountPaise: Paise;
  billDiscountPaise: Paise;
  coinDiscountPaise: Paise;
  preRoundTotalPaise: Paise;
  roundOffPaise: Paise;
  totalPaise: Paise;
}

export function calculateBillTotals(input: BillCalcInput): BillCalcResult {
  let subtotalPaise = 0;
  let itemDiscountPaise = 0;
  let afterItemDiscountsPaise = 0;

  for (const line of input.lines) {
    subtotalPaise += assertIntegerPaise(line.subtotalPaise, 'line.subtotalPaise');
    itemDiscountPaise += assertIntegerPaise(line.discountPaise, 'line.discountPaise');
    afterItemDiscountsPaise += assertIntegerPaise(line.lineTotalPaise, 'line.lineTotalPaise');
  }

  let rawBillDiscount = 0;
  if (input.billDiscountPaise !== undefined) {
    rawBillDiscount = assertIntegerPaise(input.billDiscountPaise, 'billDiscountPaise');
  } else if (input.billDiscountPercent !== undefined) {
    if (
      !Number.isFinite(input.billDiscountPercent) ||
      input.billDiscountPercent < 0 ||
      input.billDiscountPercent > 100
    ) {
      throw new RangeError(`billDiscountPercent must be between 0 and 100`);
    }
    const basisPoints = Math.round(input.billDiscountPercent * 100);
    rawBillDiscount = Math.round((afterItemDiscountsPaise * basisPoints) / 10000);
  }

  const billDiscountPaise = Math.max(0, Math.min(afterItemDiscountsPaise, rawBillDiscount));
  const afterBillDiscountPaise = afterItemDiscountsPaise - billDiscountPaise;

  const rawCoinDiscount =
    input.coinDiscountPaise !== undefined
      ? assertIntegerPaise(input.coinDiscountPaise, 'coinDiscountPaise')
      : 0;
  const coinDiscountPaise = Math.max(0, Math.min(afterBillDiscountPaise, rawCoinDiscount));

  const preRoundTotalPaise = afterBillDiscountPaise - coinDiscountPaise;

  if (input.roundOffEnabled ?? true) {
    const { roundedPaise, roundOffPaise } = roundToNearestRupee(preRoundTotalPaise);
    return {
      subtotalPaise,
      itemDiscountPaise,
      billDiscountPaise,
      coinDiscountPaise,
      preRoundTotalPaise,
      roundOffPaise,
      totalPaise: roundedPaise,
    };
  }

  return {
    subtotalPaise,
    itemDiscountPaise,
    billDiscountPaise,
    coinDiscountPaise,
    preRoundTotalPaise,
    roundOffPaise: 0,
    totalPaise: preRoundTotalPaise,
  };
}
