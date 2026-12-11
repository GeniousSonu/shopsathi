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
  type LocalHeldBill,
  type LocalPayment,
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
