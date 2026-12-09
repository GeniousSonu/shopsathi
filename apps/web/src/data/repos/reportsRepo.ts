import { generateUuidV7 } from '@tillivo/shared';
import { db, type LocalAuditLog } from '../../lib/db';
import { enqueueOutbox } from '../sync/syncEngine';

export interface DashboardReport {
  totalSalesPaise: number;
  billsCount: number;
  returnsCount: number;
  returnsTotalPaise: number;
  cashPaise: number;
  upiPaise: number;
  creditPaise: number;
  discountTotalPaise: number;
  profitPaise: number | null;
  coinsIssued: number;
  coinsRedeemed: number;
  lowStockCount: number;
  stockValuePaise: number;
  creditDuePaise: number;
  topItems: Array<{ name: string; qty: number; revenuePaise: number }>;
}

export const reportsRepo = {
  async computeReport(params: {
    orgId: string;
    businessId: string | 'all';
    days: number;
    canViewProfit: boolean;
  }): Promise<DashboardReport> {
    const cutoffIso = new Date(Date.now() - params.days * 24 * 60 * 60 * 1000).toISOString();

    const businesses = await db.businesses.where('orgId').equals(params.orgId).toArray();
    const bizIds = params.businessId === 'all' ? businesses.map((b) => b.id) : [params.businessId];
    const bizSet = new Set(bizIds);

    const [bills, billItems, payments, variants, movements, coinRows, creditRows, returnRows] =
      await Promise.all([
        db.bills
          .filter(
            (b) => bizSet.has(b.businessId) && b.status === 'completed' && b.createdAt >= cutoffIso,
          )
          .toArray(),
        db.billItems.filter((bi) => bizSet.has(bi.businessId)).toArray(),
        db.payments.filter((p) => bizSet.has(p.businessId)).toArray(),
        db.variants.filter((v) => bizSet.has(v.businessId) && v.active).toArray(),
        db.stockMovements.filter((m) => bizSet.has(m.businessId)).toArray(),
        db.coinLedger
          .where('orgId')
          .equals(params.orgId)
          .filter((c) => bizSet.has(c.businessId) && c.createdAt >= cutoffIso)
          .toArray(),
        db.creditLedger.where('orgId').equals(params.orgId).toArray(),
        db.returns
          .filter((r) => bizSet.has(r.businessId) && r.createdAt >= cutoffIso)
          .toArray(),
      ]);

    const billIdSet = new Set(bills.map((b) => b.id));
    let totalSalesPaise = 0;
    let discountTotalPaise = 0;
    for (const b of bills) {
      totalSalesPaise += b.totalPaise;
      discountTotalPaise += b.itemDiscountPaise + b.billDiscountPaise + b.coinDiscountPaise;
    }
    const returnsTotalPaise = returnRows.reduce((sum, r) => sum + r.refundPaise, 0);
    totalSalesPaise = Math.max(0, totalSalesPaise - returnsTotalPaise);

    let cashPaise = 0;
    let upiPaise = 0;
    let creditPaise = 0;
    for (const p of payments) {
      if (!billIdSet.has(p.billId)) continue;
      if (p.method === 'cash') cashPaise += p.amountPaise;
      else if (p.method === 'upi') upiPaise += p.amountPaise;
      else if (p.method === 'credit') creditPaise += p.amountPaise;
    }

    let totalCostPaise = 0;
    const itemMap = new Map<string, { name: string; qty: number; revenuePaise: number }>();
    for (const bi of billItems) {
      if (!billIdSet.has(bi.billId)) continue;
      totalCostPaise += (bi.costSnapshotPaise ?? 0) * bi.qty;
      const existing = itemMap.get(bi.nameSnapshot) ?? {
        name: bi.nameSnapshot,
        qty: 0,
        revenuePaise: 0,
      };
      existing.qty += bi.qty;
      existing.revenuePaise += bi.lineTotalPaise;
      itemMap.set(bi.nameSnapshot, existing);
    }

    const topItems = [...itemMap.values()].sort((a, b) => b.qty - a.qty).slice(0, 5);

    const stockMap = new Map<string, number>();
    for (const m of movements) {
      stockMap.set(m.variantId, (stockMap.get(m.variantId) ?? 0) + m.qtyDelta);
    }

    let lowStockCount = 0;
    let stockValuePaise = 0;
    for (const v of variants) {
      const qty = stockMap.get(v.id) ?? 0;
      if (qty <= v.reorderLevel) lowStockCount++;
      if (qty > 0) stockValuePaise += qty * v.pricePaise;
    }

    const coinsIssued = coinRows
      .filter((c) => c.type === 'earn')
      .reduce((sum, c) => sum + c.coins, 0);
    const coinsRedeemed = Math.abs(
      coinRows.filter((c) => c.type === 'redeem').reduce((sum, c) => sum + c.coins, 0),
    );

    const creditDuePaise = Math.max(
      0,
      creditRows.reduce(
        (sum, cr) => sum + (cr.type === 'charge' ? cr.amountPaise : -cr.amountPaise),
        0,
      ),
    );

    return {
      totalSalesPaise,
      billsCount: bills.length,
      returnsCount: returnRows.length,
      returnsTotalPaise,
      cashPaise,
      upiPaise,
      creditPaise,
      discountTotalPaise,
      profitPaise: params.canViewProfit ? totalSalesPaise - totalCostPaise : null,
      coinsIssued,
      coinsRedeemed,
      lowStockCount,
      stockValuePaise,
      creditDuePaise,
      topItems,
    };
  },

  async recordDayClose(params: {
    orgId: string;
    businessId: string;
    expectedCashPaise: number;
    countedCashPaise: number;
    userId: string;
  }): Promise<{ differencePaise: number }> {
    const differencePaise = params.countedCashPaise - params.expectedCashPaise;
    const now = new Date().toISOString();
    const audit: LocalAuditLog = {
      id: generateUuidV7(),
      orgId: params.orgId,
      businessId: params.businessId,
      actor: params.userId,
      action: 'day_close',
      entity: 'businesses',
      entityId: params.businessId,
      meta: {
        expectedCashPaise: params.expectedCashPaise,
        countedCashPaise: params.countedCashPaise,
        differencePaise,
      },
      createdAt: now,
      updatedAt: now,
    };
    await db.transaction('rw', [db.auditLog, db.outbox], async () => {
      await db.auditLog.put(audit);
      await enqueueOutbox(
        db,
        'audit_log',
        'insert',
        audit.id,
        audit as unknown as Record<string, unknown>,
      );
    });
    return { differencePaise };
  },

  async buildSalesCsv(businessId: string): Promise<string> {
    const bills = await db.bills
      .where('businessId')
      .equals(businessId)
      .reverse()
      .sortBy('createdAt');
    const header = 'bill_no,date,status,subtotal_inr,discount_inr,coin_discount_inr,total_inr\n';
    const rows = bills.map(
      (b) =>
        `${b.billNo},${b.createdAt},${b.status},${(b.subtotalPaise / 100).toFixed(2)},${((b.itemDiscountPaise + b.billDiscountPaise) / 100).toFixed(2)},${(b.coinDiscountPaise / 100).toFixed(2)},${(b.totalPaise / 100).toFixed(2)}`,
    );
    return `\uFEFF${header}${rows.join('\n')}`;
  },
};
