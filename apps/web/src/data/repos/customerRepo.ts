import {
  IndianPhoneSchema,
  computeCoinBalance,
  generateUuidV7,
  type CoinBalanceSummary,
} from '@tillivo/shared';
import {
  db,
  type LocalAuditLog,
  type LocalBill,
  type LocalCoinLedger,
  type LocalCreditLedger,
  type LocalCustomer,
} from '../../lib/db';
import { enqueueOutbox } from '../sync/syncEngine';

export interface UpsertCustomerInput {
  orgId: string;
  phone: string;
  name?: string;
  whatsappOk: boolean;
  notes?: string;
}

export interface CustomerPurchase {
  bill: LocalBill;
  itemCount: number;
  returnedPaise: number;
}

export interface CustomerStats {
  /** Completed (not voided) bills, minus refunds. */
  totalSpentPaise: number;
  visits: number;
  avgBillPaise: number;
  firstVisitAt: string | null;
  lastVisitAt: string | null;
}

export interface CustomerSummary {
  customer: LocalCustomer;
  coinSummary: CoinBalanceSummary;
  creditDuePaise: number;
  /** Every bill of this customer, newest first (all years). */
  purchases: CustomerPurchase[];
  stats: CustomerStats;
  topItems: Array<{ name: string; qty: number }>;
  coinHistory: LocalCoinLedger[];
  creditHistory: LocalCreditLedger[];
}

export const customerRepo = {
  /** The customer already saved with this phone (any format), if any. */
  async findByPhone(orgId: string, phone: string): Promise<LocalCustomer | null> {
    const parsed = IndianPhoneSchema.safeParse(phone);
    if (!parsed.success) return null;
    return (
      (await db.customers
        .where('[orgId+phone]')
        .equals([orgId, parsed.data])
        .filter((c) => !c.anonymizedAt)
        .first()) ?? null
    );
  },

  async upsertCustomer(input: UpsertCustomerInput): Promise<LocalCustomer> {
    const normalizedPhone = IndianPhoneSchema.parse(input.phone);
    const now = new Date().toISOString();

    const existing = await db.customers
      .where('[orgId+phone]')
      .equals([input.orgId, normalizedPhone])
      .first();

    const customer: LocalCustomer = existing
      ? {
          ...existing,
          name: input.name?.trim() ?? existing.name,
          whatsappOk: input.whatsappOk,
          consentAt: input.whatsappOk ? (existing.consentAt ?? now) : null,
          notes: input.notes?.trim() ?? existing.notes,
          updatedAt: now,
        }
      : {
          id: generateUuidV7(),
          orgId: input.orgId,
          phone: normalizedPhone,
          name: input.name?.trim() ?? '',
          whatsappOk: input.whatsappOk,
          consentAt: input.whatsappOk ? now : null,
          notes: input.notes?.trim() ?? '',
          anonymizedAt: null,
          createdAt: now,
          updatedAt: now,
        };

    await db.transaction('rw', [db.customers, db.outbox], async () => {
      await db.customers.put(customer);
      await enqueueOutbox(
        db,
        'customers',
        'upsert',
        customer.id,
        customer as unknown as Record<string, unknown>,
      );
    });

    return customer;
  },

  async searchCustomers(
    orgId: string,
    query = '',
  ): Promise<
    Array<{
      customer: LocalCustomer;
      coinBalance: number;
      isOverdraft: boolean;
      creditDuePaise: number;
      lastVisitAt: string | null;
      totalSpentPaise: number;
    }>
  > {
    const [customers, coins, credits, bills] = await Promise.all([
      db.customers
        .where('orgId')
        .equals(orgId)
        .filter((c) => !c.anonymizedAt)
        .toArray(),
      db.coinLedger.where('orgId').equals(orgId).toArray(),
      db.creditLedger.where('orgId').equals(orgId).toArray(),
      db.bills.where('customerId').above('').toArray(),
    ]);

    const visitMap = new Map<string, { last: string; spent: number }>();
    for (const b of bills) {
      if (!b.customerId || b.status === 'void') continue;
      const v = visitMap.get(b.customerId) ?? { last: '', spent: 0 };
      v.spent += b.totalPaise;
      if (b.createdAt > v.last) v.last = b.createdAt;
      visitMap.set(b.customerId, v);
    }

    const coinMap = new Map<string, LocalCoinLedger[]>();
    for (const c of coins) {
      const list = coinMap.get(c.customerId) ?? [];
      list.push(c);
      coinMap.set(c.customerId, list);
    }

    const creditMap = new Map<string, number>();
    for (const cr of credits) {
      const delta = cr.type === 'charge' ? cr.amountPaise : -cr.amountPaise;
      creditMap.set(cr.customerId, (creditMap.get(cr.customerId) ?? 0) + delta);
    }

    const q = query.trim().toLowerCase();
    // "98765 43210", "+91 98765-43210" and "3210" all find the same customer.
    const digits = q.replace(/\D/g, '');
    return customers
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          (digits.length >= 3 && c.phone.replace(/\D/g, '').includes(digits))
        );
      })
      .map((c) => {
        const coinSummary = computeCoinBalance(coinMap.get(c.id) ?? []);
        const visit = visitMap.get(c.id);
        return {
          customer: c,
          coinBalance: coinSummary.balance,
          isOverdraft: coinSummary.isOverdraft,
          creditDuePaise: Math.max(0, creditMap.get(c.id) ?? 0),
          lastVisitAt: visit?.last || null,
          totalSpentPaise: visit?.spent ?? 0,
        };
      })
      .sort(
        (a, b) =>
          (b.lastVisitAt ?? b.customer.createdAt).localeCompare(
            a.lastVisitAt ?? a.customer.createdAt,
          ) || a.customer.name.localeCompare(b.customer.name),
      );
  },

  async getCustomerSummary(orgId: string, customerId: string): Promise<CustomerSummary | null> {
    const customer = await db.customers.get(customerId);
    if (!customer || customer.orgId !== orgId) return null;

    const [coinHistory, creditHistory, bills] = await Promise.all([
      db.coinLedger.where('customerId').equals(customerId).reverse().sortBy('createdAt'),
      db.creditLedger.where('customerId').equals(customerId).reverse().sortBy('createdAt'),
      db.bills.where('customerId').equals(customerId).reverse().sortBy('createdAt'),
    ]);
    const billIds = bills.map((b) => b.id);
    const [items, returns] = await Promise.all([
      billIds.length ? db.billItems.where('billId').anyOf(billIds).toArray() : [],
      billIds.length ? db.returns.where('originalBillId').anyOf(billIds).toArray() : [],
    ]);
    const live = new Set(bills.filter((b) => b.status !== 'void').map((b) => b.id));
    const qtyByBill = new Map<string, number>();
    const qtyByName = new Map<string, number>();
    for (const i of items) {
      qtyByBill.set(i.billId, (qtyByBill.get(i.billId) ?? 0) + i.qty);
      if (live.has(i.billId))
        qtyByName.set(i.nameSnapshot, (qtyByName.get(i.nameSnapshot) ?? 0) + i.qty);
    }
    const refundByBill = new Map<string, number>();
    for (const r of returns) {
      refundByBill.set(r.originalBillId, (refundByBill.get(r.originalBillId) ?? 0) + r.refundPaise);
    }
    const liveBills = bills.filter((b) => live.has(b.id));
    const spent = liveBills.reduce(
      (sum, b) => sum + b.totalPaise - (refundByBill.get(b.id) ?? 0),
      0,
    );

    const coinSummary = computeCoinBalance(coinHistory);
    const creditDuePaise = Math.max(
      0,
      creditHistory.reduce(
        (sum, r) => sum + (r.type === 'charge' ? r.amountPaise : -r.amountPaise),
        0,
      ),
    );

    return {
      customer,
      coinSummary,
      creditDuePaise,
      purchases: bills.map((bill) => ({
        bill,
        itemCount: qtyByBill.get(bill.id) ?? 0,
        returnedPaise: refundByBill.get(bill.id) ?? 0,
      })),
      stats: {
        totalSpentPaise: spent,
        visits: liveBills.length,
        avgBillPaise: liveBills.length ? Math.round(spent / liveBills.length) : 0,
        firstVisitAt: liveBills.at(-1)?.createdAt ?? null,
        lastVisitAt: liveBills[0]?.createdAt ?? null,
      },
      topItems: [...qtyByName.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, qty]) => ({ name, qty })),
      coinHistory: coinHistory.slice(0, 30),
      creditHistory: creditHistory.slice(0, 30),
    };
  },

  async adjustCoins(params: {
    orgId: string;
    customerId: string;
    businessId: string;
    coins: number;
    note: string;
    userId: string;
  }): Promise<void> {
    if (!Number.isSafeInteger(params.coins) || params.coins === 0) {
      throw new RangeError('Coins adjustment must be a non-zero integer');
    }
    if (!params.note.trim()) {
      throw new Error('customers.errors.reasonRequired');
    }

    const now = new Date().toISOString();
    const entry: LocalCoinLedger = {
      id: generateUuidV7(),
      orgId: params.orgId,
      customerId: params.customerId,
      businessId: params.businessId,
      billId: null,
      type: 'adjust',
      coins: params.coins,
      note: params.note.trim(),
      createdBy: params.userId,
      createdAt: now,
      updatedAt: now,
    };
    const audit: LocalAuditLog = {
      id: generateUuidV7(),
      orgId: params.orgId,
      businessId: params.businessId,
      actor: params.userId,
      action: 'coin_adjust',
      entity: 'coin_ledger',
      entityId: entry.id,
      meta: { customerId: params.customerId, coins: params.coins },
      createdAt: now,
      updatedAt: now,
    };

    await db.transaction('rw', [db.coinLedger, db.auditLog, db.outbox], async () => {
      await db.coinLedger.put(entry);
      await enqueueOutbox(
        db,
        'coin_ledger',
        'insert',
        entry.id,
        entry as unknown as Record<string, unknown>,
      );
      await db.auditLog.put(audit);
      await enqueueOutbox(
        db,
        'audit_log',
        'insert',
        audit.id,
        audit as unknown as Record<string, unknown>,
      );
    });
  },

  async recordCreditPayment(params: {
    orgId: string;
    customerId: string;
    businessId: string;
    amountPaise: number;
    note: string;
    userId: string;
  }): Promise<void> {
    if (!Number.isSafeInteger(params.amountPaise) || params.amountPaise <= 0) {
      throw new RangeError('Payment amount must be positive');
    }
    const now = new Date().toISOString();
    const entry: LocalCreditLedger = {
      id: generateUuidV7(),
      orgId: params.orgId,
      customerId: params.customerId,
      businessId: params.businessId,
      type: 'payment',
      amountPaise: params.amountPaise,
      billId: null,
      note: params.note.trim() || 'Udhaar payment',
      createdBy: params.userId,
      createdAt: now,
      updatedAt: now,
    };

    await db.transaction('rw', [db.creditLedger, db.outbox], async () => {
      await db.creditLedger.put(entry);
      await enqueueOutbox(
        db,
        'credit_ledger',
        'insert',
        entry.id,
        entry as unknown as Record<string, unknown>,
      );
    });
  },

  async anonymizeCustomer(orgId: string, customerId: string, userId: string): Promise<void> {
    const existing = await db.customers.get(customerId);
    if (!existing || existing.orgId !== orgId) return;

    const now = new Date().toISOString();
    const updated: LocalCustomer = {
      ...existing,
      phone: `ANON-${existing.id.slice(0, 8)}`,
      name: 'Deleted Customer',
      whatsappOk: false,
      notes: '',
      anonymizedAt: now,
      updatedAt: now,
    };
    const audit: LocalAuditLog = {
      id: generateUuidV7(),
      orgId,
      businessId: null,
      actor: userId,
      action: 'customer_anonymized',
      entity: 'customers',
      entityId: customerId,
      meta: {},
      createdAt: now,
      updatedAt: now,
    };

    await db.transaction('rw', [db.customers, db.auditLog, db.outbox], async () => {
      await db.customers.put(updated);
      await enqueueOutbox(
        db,
        'customers',
        'upsert',
        updated.id,
        updated as unknown as Record<string, unknown>,
      );
      await db.auditLog.put(audit);
      await enqueueOutbox(
        db,
        'audit_log',
        'insert',
        audit.id,
        audit as unknown as Record<string, unknown>,
      );
    });
  },
};
