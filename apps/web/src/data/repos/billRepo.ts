import {
  generateUuidV7,
  validatePaymentsTotal,
  type CalculateBillOutput,
  type PaymentEntryInput,
} from '@tillivo/shared';
import {
  db,
  metaDb,
  type LocalAuditLog,
  type LocalBill,
  type LocalBillItem,
  type LocalCoinLedger,
  type LocalCreditLedger,
  type LocalCustomer,
  type LocalHeldBill,
  type LocalPayment,
  type LocalReturn,
  type LocalReturnItem,
  type LocalStockMovement,
} from '../../lib/db';
import { hashSaltedSecret, randomHex } from '../../lib/crypto';
import { enqueueOutbox, ensureDeviceAndNextBillNo } from '../sync/syncEngine';

const MAX_HELD_BILLS = 5;

export interface CompleteBillInput {
  orgId: string;
  businessId: string;
  businessCode: string;
  userId: string;
  customerId: string | null;
  billCalc: CalculateBillOutput;
  payments: PaymentEntryInput[];
  approvedBy: string | null;
}

export interface CompletedBillBundle {
  bill: LocalBill;
  items: LocalBillItem[];
  payments: LocalPayment[];
  earnedCoins: number;
}

export type BillPeriod = 'today' | 'yesterday' | '7d' | '30d' | 'all';
export type PaymentMethod = LocalPayment['method'];

/** [from, to) ISO bounds of a period, counted in the device's local days. */
export function periodRange(period: BillPeriod, now = new Date()): { from: string; to: string } {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysAgo = (n: number) => new Date(startOfToday.getTime() - n * 86_400_000).toISOString();
  const tomorrow = new Date(startOfToday.getTime() + 86_400_000).toISOString();
  switch (period) {
    case 'today':
      return { from: startOfToday.toISOString(), to: tomorrow };
    case 'yesterday':
      return { from: daysAgo(1), to: startOfToday.toISOString() };
    case '7d':
      return { from: daysAgo(6), to: tomorrow };
    case '30d':
      return { from: daysAgo(29), to: tomorrow };
    case 'all':
      return { from: '', to: '\uffff' };
  }
}

export interface BillHistoryRow {
  bill: LocalBill;
  customerName: string | null;
  customerPhone: string | null;
  itemCount: number;
  methods: PaymentMethod[];
  returnedPaise: number;
}

export interface BillHistoryEvent {
  kind: 'created' | 'return' | 'exchange' | 'void';
  at: string;
  by: string | null;
  amountPaise?: number;
  refundMethod?: LocalReturn['refundMethod'];
  reason?: string;
  items?: Array<{ name: string; qty: number }>;
  linkedBillId?: string | null;
  linkedBillNo?: string | null;
}

export interface BillHistoryDetail {
  bundle: CompletedBillBundle;
  customer: LocalCustomer | null;
  createdByName: string | null;
  approvedByName: string | null;
  coinsRedeemedPaise: number;
  creditPaise: number;
  returnedQtyByItem: Record<string, number>;
  events: BillHistoryEvent[];
}

export const billRepo = {
  async verifyApproverPin(orgId: string, pin: string): Promise<string | null> {
    const accounts = await metaDb.authAccounts
      .where('orgId')
      .equals(orgId)
      .filter((a) => a.active && (a.role === 'owner' || a.role === 'manager'))
      .toArray();

    for (const acc of accounts) {
      const hash = await hashSaltedSecret(pin, acc.salt);
      if (hash === acc.secretHash) return acc.id;
    }
    return null;
  },

  async listHeldBills(businessId: string): Promise<LocalHeldBill[]> {
    return db.heldBills.where('businessId').equals(businessId).sortBy('createdAt');
  },

  async holdBill(input: Omit<LocalHeldBill, 'id' | 'createdAt'>): Promise<LocalHeldBill> {
    const existing = await db.heldBills.where('businessId').equals(input.businessId).count();
    if (existing >= MAX_HELD_BILLS) {
      throw new Error('bill.errors.maxHeldReached');
    }
    const held: LocalHeldBill = {
      ...input,
      id: generateUuidV7(),
      createdAt: new Date().toISOString(),
    };
    await db.heldBills.put(held);
    return held;
  },

  async removeHeldBill(id: string): Promise<void> {
    await db.heldBills.delete(id);
  },

  async completeBillAtomic(input: CompleteBillInput): Promise<CompletedBillBundle> {
    const { billCalc, payments } = input;
    if (billCalc.lines.length === 0) {
      throw new Error('bill.errors.emptyCart');
    }
    if (!validatePaymentsTotal(payments, billCalc.totals.totalPaise)) {
      throw new Error('bill.errors.paymentMismatch');
    }
    const hasCredit = payments.some((p) => p.method === 'credit' && p.amountPaise > 0);
    if (hasCredit && !input.customerId) {
      throw new Error('bill.errors.customerRequiredForCredit');
    }

    const { deviceId, billNo } = await ensureDeviceAndNextBillNo(
      db,
      input.businessId,
      input.businessCode,
    );
    const now = new Date().toISOString();
    const billId = generateUuidV7();
    const publicToken = randomHex(16); // 128-bit random token per PRD 11

    const bill: LocalBill = {
      id: billId,
      businessId: input.businessId,
      billNo,
      deviceId,
      customerId: input.customerId,
      subtotalPaise: billCalc.totals.subtotalPaise,
      itemDiscountPaise: billCalc.totals.itemDiscountPaise,
      billDiscountPaise: billCalc.totals.billDiscountPaise,
      coinRedeemed: billCalc.redeemedCoins,
      coinDiscountPaise: billCalc.totals.coinDiscountPaise,
      roundOffPaise: billCalc.totals.roundOffPaise,
      totalPaise: billCalc.totals.totalPaise,
      status: 'completed',
      approvedBy: input.approvedBy,
      publicToken,
      createdBy: input.userId,
      createdAt: now,
      updatedAt: now,
    };

    const items: LocalBillItem[] = billCalc.lines.map((line) => ({
      id: generateUuidV7(),
      billId,
      businessId: input.businessId,
      variantId: line.variantId,
      nameSnapshot: line.name,
      barcodeSnapshot: line.barcode,
      attributesSnapshot: { size: line.size, color: line.color },
      qty: line.qty,
      mrpPaise: line.mrpPaise,
      unitPricePaise: line.unitPricePaise,
      discountPaise: line.calc.discountPaise,
      lineTotalPaise: line.calc.lineTotalPaise,
      costSnapshotPaise: line.costPaise,
      createdAt: now,
      updatedAt: now,
    }));

    const paymentRows: LocalPayment[] = payments
      .filter((p) => p.amountPaise > 0 || payments.length === 1)
      .map((p) => ({
        id: generateUuidV7(),
        billId,
        businessId: input.businessId,
        method: p.method,
        amountPaise: p.amountPaise,
        reference: p.reference?.trim() ?? '',
        createdAt: now,
        updatedAt: now,
      }));

    const stockRows: LocalStockMovement[] = billCalc.lines.map((line) => ({
      id: generateUuidV7(),
      businessId: input.businessId,
      variantId: line.variantId,
      qtyDelta: -line.qty,
      reason: 'sale',
      refId: billId,
      note: billNo,
      createdBy: input.userId,
      deviceId,
      createdAt: now,
      updatedAt: now,
    }));

    const coinRows: LocalCoinLedger[] = [];
    if (input.customerId && billCalc.redeemedCoins > 0) {
      coinRows.push({
        id: generateUuidV7(),
        orgId: input.orgId,
        customerId: input.customerId,
        businessId: input.businessId,
        billId,
        type: 'redeem',
        coins: -billCalc.redeemedCoins,
        note: billNo,
        createdBy: input.userId,
        createdAt: now,
        updatedAt: now,
      });
    }
    if (input.customerId && billCalc.earnedCoins > 0) {
      coinRows.push({
        id: generateUuidV7(),
        orgId: input.orgId,
        customerId: input.customerId,
        businessId: input.businessId,
        billId,
        type: 'earn',
        coins: billCalc.earnedCoins,
        note: billNo,
        createdBy: input.userId,
        createdAt: now,
        updatedAt: now,
      });
    }

    const creditRows: LocalCreditLedger[] = paymentRows
      .filter((p) => p.method === 'credit' && p.amountPaise > 0 && input.customerId)
      .map((p) => ({
        id: generateUuidV7(),
        orgId: input.orgId,
        customerId: input.customerId!,
        businessId: input.businessId,
        type: 'charge',
        amountPaise: p.amountPaise,
        billId,
        note: billNo,
        createdBy: input.userId,
        createdAt: now,
        updatedAt: now,
      }));

    await db.transaction(
      'rw',
      [
        db.bills,
        db.billItems,
        db.payments,
        db.stockMovements,
        db.coinLedger,
        db.creditLedger,
        db.auditLog,
        db.outbox,
      ],
      async () => {
        await db.bills.put(bill);
        await enqueueOutbox(
          db,
          'bills',
          'insert',
          bill.id,
          bill as unknown as Record<string, unknown>,
        );

        for (const item of items) {
          await db.billItems.put(item);
          await enqueueOutbox(
            db,
            'bill_items',
            'insert',
            item.id,
            item as unknown as Record<string, unknown>,
          );
        }

        for (const pay of paymentRows) {
          await db.payments.put(pay);
          await enqueueOutbox(
            db,
            'payments',
            'insert',
            pay.id,
            pay as unknown as Record<string, unknown>,
          );
        }

        for (const mov of stockRows) {
          await db.stockMovements.put(mov);
          await enqueueOutbox(
            db,
            'stock_movements',
            'insert',
            mov.id,
            mov as unknown as Record<string, unknown>,
          );
        }

        for (const coin of coinRows) {
          await db.coinLedger.put(coin);
          await enqueueOutbox(
            db,
            'coin_ledger',
            'insert',
            coin.id,
            coin as unknown as Record<string, unknown>,
          );
        }

        for (const cred of creditRows) {
          await db.creditLedger.put(cred);
          await enqueueOutbox(
            db,
            'credit_ledger',
            'insert',
            cred.id,
            cred as unknown as Record<string, unknown>,
          );
        }

        if (input.approvedBy) {
          const audit: LocalAuditLog = {
            id: generateUuidV7(),
            orgId: input.orgId,
            businessId: input.businessId,
            actor: input.approvedBy,
            action: 'discount_approved',
            entity: 'bills',
            entityId: billId,
            meta: {
              billNo,
              requestedBy: input.userId,
              discountPercent: billCalc.effectiveDiscountPercent,
            },
            createdAt: now,
            updatedAt: now,
          };
          await db.auditLog.put(audit);
          await enqueueOutbox(
            db,
            'audit_log',
            'insert',
            audit.id,
            audit as unknown as Record<string, unknown>,
          );
        }
      },
    );

    return {
      bill,
      items,
      payments: paymentRows,
      earnedCoins: input.customerId ? billCalc.earnedCoins : 0,
    };
  },

  async getBillBundle(billId: string): Promise<CompletedBillBundle | null> {
    const bill = await db.bills.get(billId);
    if (!bill) return null;
    const [items, payments, coinRows] = await Promise.all([
      db.billItems.where('billId').equals(billId).toArray(),
      db.payments.where('billId').equals(billId).toArray(),
      db.coinLedger.where('billId').equals(billId).toArray(),
    ]);
    const earnedCoins = coinRows
      .filter((c) => c.type === 'earn')
      .reduce((sum, c) => sum + c.coins, 0);
    return { bill, items, payments, earnedCoins };
  },

  /**
   * Bills of one shop for the Bills screen. A search (bill number, customer name or phone
   * digits) looks across all dates, because people come back for old bills.
   * ponytail: loads the whole period in memory; add a [businessId+createdAt] index and
   * cursor paging if a shop passes ~50k bills.
   */
  async listBillHistory(input: {
    orgId: string;
    businessId: string;
    period: BillPeriod;
    query?: string;
    method?: PaymentMethod | 'all';
    /** Cashiers only see the bills they made. */
    createdBy?: string | null;
  }): Promise<BillHistoryRow[]> {
    const q = (input.query ?? '').trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    let bills: LocalBill[];
    if (q) {
      const matchedCustomers = await db.customers
        .where('orgId')
        .equals(input.orgId)
        .filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            (digits.length >= 3 && c.phone.replace(/\D/g, '').includes(digits)),
        )
        .primaryKeys();
      const customerIds = new Set(matchedCustomers);
      bills = await db.bills
        .where('businessId')
        .equals(input.businessId)
        .filter(
          (b) =>
            b.billNo.toLowerCase().includes(q) ||
            (b.customerId !== null && customerIds.has(b.customerId)),
        )
        .toArray();
    } else {
      const { from, to } = periodRange(input.period);
      bills = await db.bills
        .where('createdAt')
        .between(from, to, true, false)
        .filter((b) => b.businessId === input.businessId)
        .toArray();
    }
    if (input.createdBy) bills = bills.filter((b) => b.createdBy === input.createdBy);
    bills.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const ids = bills.map((b) => b.id);
    const customerIds = [
      ...new Set(bills.map((b) => b.customerId).filter((id): id is string => !!id)),
    ];
    const [payments, items, returns, customers] = await Promise.all([
      ids.length ? db.payments.where('billId').anyOf(ids).toArray() : [],
      ids.length ? db.billItems.where('billId').anyOf(ids).toArray() : [],
      ids.length ? db.returns.where('originalBillId').anyOf(ids).toArray() : [],
      customerIds.length ? db.customers.bulkGet(customerIds) : [],
    ]);
    const methodsByBill = new Map<string, Set<PaymentMethod>>();
    for (const p of payments) {
      if (p.amountPaise <= 0) continue;
      const set = methodsByBill.get(p.billId) ?? new Set<PaymentMethod>();
      set.add(p.method);
      methodsByBill.set(p.billId, set);
    }
    const qtyByBill = new Map<string, number>();
    for (const i of items) qtyByBill.set(i.billId, (qtyByBill.get(i.billId) ?? 0) + i.qty);
    const returnedByBill = new Map<string, number>();
    for (const r of returns) {
      returnedByBill.set(
        r.originalBillId,
        (returnedByBill.get(r.originalBillId) ?? 0) + r.refundPaise,
      );
    }
    const customerById = new Map(
      (customers as Array<LocalCustomer | undefined>)
        .filter((c): c is LocalCustomer => !!c)
        .map((c) => [c.id, c]),
    );

    const rows: BillHistoryRow[] = [];
    for (const bill of bills) {
      const methods = [...(methodsByBill.get(bill.id) ?? [])];
      if (input.method && input.method !== 'all' && !methods.includes(input.method)) continue;
      const customer = bill.customerId ? customerById.get(bill.customerId) : undefined;
      rows.push({
        bill,
        customerName: customer ? customer.name.trim() || null : null,
        customerPhone: customer?.phone ?? null,
        itemCount: qtyByBill.get(bill.id) ?? 0,
        methods,
        returnedPaise: returnedByBill.get(bill.id) ?? 0,
      });
    }
    return rows;
  },

  /** Everything that happened to one bill: who made it, returns, exchanges, void. */
  async getBillHistory(billId: string): Promise<BillHistoryDetail | null> {
    const bundle = await this.getBillBundle(billId);
    if (!bundle) return null;
    const { bill } = bundle;
    const [customer, returns, creditRows, auditRows, accounts, exchangeOf] = await Promise.all([
      bill.customerId ? db.customers.get(bill.customerId) : Promise.resolve(undefined),
      db.returns.where('originalBillId').equals(bill.id).toArray(),
      db.creditLedger.where('billId').equals(bill.id).toArray(),
      db.auditLog
        .where('businessId')
        .equals(bill.businessId)
        .filter((a) => a.entityId === bill.id && a.action === 'bill_voided')
        .toArray(),
      metaDb.authAccounts.toArray(),
      bill.exchangeOf ? db.bills.get(bill.exchangeOf) : Promise.resolve(undefined),
    ]);
    const returnItems: LocalReturnItem[] = returns.length
      ? await db.returnItems
          .where('returnId')
          .anyOf(returns.map((r) => r.id))
          .toArray()
      : [];
    const exchangeBills = await db.bills.bulkGet(
      returns.map((r) => r.exchangeBillId).filter((id): id is string => !!id),
    );
    const exchangeNo = new Map(
      exchangeBills.filter((b): b is LocalBill => !!b).map((b) => [b.id, b.billNo]),
    );
    const nameOf = (userId: string | null): string | null =>
      userId ? (accounts.find((a) => a.id === userId)?.displayName ?? null) : null;
    const itemName = new Map(bundle.items.map((i) => [i.id, i.nameSnapshot]));

    const returnedQtyByItem: Record<string, number> = {};
    for (const ri of returnItems) {
      returnedQtyByItem[ri.billItemId] = (returnedQtyByItem[ri.billItemId] ?? 0) + ri.qty;
    }

    const events: BillHistoryEvent[] = [
      { kind: 'created', at: bill.createdAt, by: nameOf(bill.createdBy) },
    ];
    if (exchangeOf) {
      events.push({
        kind: 'exchange',
        at: bill.createdAt,
        by: null,
        linkedBillId: exchangeOf.id,
        linkedBillNo: exchangeOf.billNo,
      });
    }
    for (const r of returns) {
      events.push({
        kind: 'return',
        at: r.createdAt,
        by: nameOf(r.createdBy),
        amountPaise: r.refundPaise,
        refundMethod: r.refundMethod,
        reason: r.reason || undefined,
        items: returnItems
          .filter((ri) => ri.returnId === r.id)
          .map((ri) => ({ name: itemName.get(ri.billItemId) ?? '', qty: ri.qty })),
        linkedBillId: r.exchangeBillId ?? null,
        linkedBillNo: r.exchangeBillId ? (exchangeNo.get(r.exchangeBillId) ?? null) : null,
      });
    }
    for (const a of auditRows) {
      events.push({
        kind: 'void',
        at: a.createdAt,
        by: nameOf(a.actor),
        reason: typeof a.meta?.reason === 'string' ? a.meta.reason : undefined,
      });
    }
    events.sort((x, y) => x.at.localeCompare(y.at));

    return {
      bundle,
      customer: customer ?? null,
      createdByName: nameOf(bill.createdBy),
      approvedByName: nameOf(bill.approvedBy),
      coinsRedeemedPaise: bill.coinDiscountPaise,
      creditPaise: creditRows
        .filter((c) => c.type === 'charge')
        .reduce((sum, c) => sum + c.amountPaise, 0),
      returnedQtyByItem,
      events,
    };
  },

  /** Newest bills of one business with the customer's display name (walks the createdAt index). */
  async listRecentBills(
    businessId: string,
    limit = 5,
  ): Promise<Array<{ bill: LocalBill; customerName: string | null }>> {
    const bills = await db.bills
      .orderBy('createdAt')
      .reverse()
      .filter((b) => b.businessId === businessId)
      .limit(limit)
      .toArray();
    const ids = [...new Set(bills.map((b) => b.customerId).filter((id): id is string => !!id))];
    const customers = ids.length ? await db.customers.bulkGet(ids) : [];
    const names = new Map(
      customers.filter((c) => !!c).map((c) => [c.id, c.name.trim() || c.phone]),
    );
    return bills.map((bill) => ({
      bill,
      customerName: bill.customerId ? (names.get(bill.customerId) ?? null) : null,
    }));
  },
};
