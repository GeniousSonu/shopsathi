export const RETURN_REASONS = [
  'wrong_size',
  'defect',
  'wrong_item',
  'changed_mind',
  'other',
] as const;

export type ReturnReason = (typeof RETURN_REASONS)[number];

/**
 * Allocates an integer paise amount across items proportionally using the
 * largest-remainder (Hamilton) method so the parts sum EXACTLY to `totalPaise`.
 */
export function allocateProportionalPaise(totalPaise: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const cleanTotal = Math.trunc(totalPaise);
  const sumWeights = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (cleanTotal === 0 || sumWeights <= 0) {
    return weights.map(() => 0);
  }

  const exact = weights.map((w) => (cleanTotal * Math.max(0, w)) / sumWeights);
  const floors = exact.map((v) => Math.floor(v));
  let remainder = cleanTotal - floors.reduce((s, f) => s + f, 0);

  const ranked = exact
    .map((v, idx) => ({ idx, frac: v - floors[idx]! }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);

  for (let i = 0; i < ranked.length && remainder > 0; i++) {
    floors[ranked[i]!.idx]! += 1;
    remainder--;
  }
  return floors;
}

export interface BillLineForReturn {
  billItemId: string;
  variantId: string;
  soldQty: number;
  alreadyReturnedQty: number;
  lineTotalPaise: number;
}

export interface ReturnLineRequest {
  billItemId: string;
  returnQty: number;
}

export interface ReturnPreviewResult {
  refundPaise: number;
  lineRefundsPaise: Record<string, number>;
  earnedCoinsReversed: number;
  redeemedCoinsRestored: number;
  overReturnDetected: boolean;
}

export function calculateReturnPreview(input: {
  billSubtotalAfterLineDiscountsPaise: number;
  billDiscountPaise: number;
  coinDiscountPaise: number;
  billTotalPaise: number;
  earnedCoinsOnBill: number;
  redeemedCoinsOnBill: number;
  lines: BillLineForReturn[];
  requests: ReturnLineRequest[];
}): ReturnPreviewResult {
  const weights = input.lines.map((l) => Math.max(0, l.lineTotalPaise));
  const extraDiscountTotal = Math.max(0, input.billDiscountPaise + input.coinDiscountPaise);
  const allocatedExtraDiscounts = allocateProportionalPaise(extraDiscountTotal, weights);

  const lineNetValues = new Map<string, { line: BillLineForReturn; netLinePaise: number }>();
  input.lines.forEach((line, idx) => {
    const net = Math.max(0, line.lineTotalPaise - (allocatedExtraDiscounts[idx] ?? 0));
    lineNetValues.set(line.billItemId, { line, netLinePaise: net });
  });

  const lineRefundsPaise: Record<string, number> = {};
  let refundPaise = 0;
  let overReturnDetected = false;

  for (const req of input.requests) {
    if (req.returnQty <= 0) continue;
    const entry = lineNetValues.get(req.billItemId);
    if (!entry) continue;
    const { line, netLinePaise } = entry;
    const remaining = Math.max(0, line.soldQty - line.alreadyReturnedQty);
    if (req.returnQty > remaining) {
      overReturnDetected = true;
    }
    const unitRefunds = allocateProportionalPaise(
      netLinePaise,
      Array.from({ length: Math.max(1, line.soldQty) }, () => 1),
    );
    const qtyToUse = Math.min(req.returnQty, line.soldQty);
    const lineRefund = unitRefunds.slice(0, qtyToUse).reduce((s, v) => s + v, 0);
    lineRefundsPaise[req.billItemId] = lineRefund;
    refundPaise += lineRefund;
  }

  const ratio =
    input.billTotalPaise > 0 ? Math.min(1, refundPaise / input.billTotalPaise) : 0;
  const earnedCoinsReversed = Math.floor(Math.max(0, input.earnedCoinsOnBill) * ratio);
  const redeemedCoinsRestored = Math.floor(Math.max(0, input.redeemedCoinsOnBill) * ratio);

  return {
    refundPaise,
    lineRefundsPaise,
    earnedCoinsReversed,
    redeemedCoinsRestored,
    overReturnDetected,
  };
}

export function isOutsideReturnWindow(
  billCreatedAtIso: string,
  nowMs: number,
  windowDays = 30,
): boolean {
  const createdMs = Date.parse(billCreatedAtIso);
  if (!Number.isFinite(createdMs)) return false;
  return nowMs - createdMs > windowDays * 86400_000;
}

