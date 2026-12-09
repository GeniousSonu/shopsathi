import {
  calculateReturnPreview,
  calculateReversalCoins,
  generateUuidV7,
  paiseToRupees,
} from '@tillivo/shared';
import {
  db,
  type LocalAuditLog,
  type LocalBill,
  type LocalBillItem,
  type LocalCoinLedger,
  type LocalCreditLedger,
  type LocalPayment,
  type LocalReturn,
  type LocalReturnItem,
  type LocalStockMovement,
} from '../../lib/db';
import { enqueueOutbox } from '../sync/syncEngine';

export interface ReturnItemSelection {
  billItemId: string;
  variantId: string;
  qty: number;
  refundPaise?: number;
  restock: boolean;
  damaged: boolean;
}

export interface ProcessReturnInput {
  id?: string;
  orgId: string;
  businessId: string;
  billId: string;
  items: ReturnItemSelection[];
  refundMethod: 'cash' | 'upi' | 'coins' | 'credit';
  reason: string;
  approvedBy: string | null;
  exchangeBillId?: string | null;
  userId: string;
}

export interface BillSearchBundle {
  bill: LocalBill;
  items: LocalBillItem[];
  returns: LocalReturn[];
  alreadyReturnedByItemId: Record<string, number>;
  customerPhone?: string;
  customerName?: string;
}

export const returnRepo = {
  async searchBills(
    businessId: string,
    query = '',
    filter: 'all' | 'void' | 'has_returns' = 'all',
  ): Promise<BillSearchBundle[]> {
    const [bills, allItems, allReturns, allReturnItems, allCustomers] = await Promise.all([
      db.bills.where('businessId').equals(businessId).reverse().sortBy('createdAt'),
      db.billItems.where('businessId').equals(businessId).toArray(),
      db.returns.where('businessId').equals(businessId).toArray(),
      db.returnItems.where('businessId').equals(businessId).toArray(),
      db.customers.toArray(),
    ]);

    const itemsByBill = new Map<string, LocalBillItem[]>();
    for (const bi of allItems) {
      const list = itemsByBill.get(bi.billId) ?? [];
      list.push(bi);
      itemsByBill.set(bi.billId, list);
    }

    const returnsByBill = new Map<string, LocalReturn[]>();
    for (const r of allReturns) {
      const list = returnsByBill.get(r.originalBillId) ?? [];
      list.push(r);
      returnsByBill.set(r.originalBillId, list);
    }

    const returnedQtyByBillItem = new Map<string, number>();
    for (const ri of allReturnItems) {
      returnedQtyByBillItem.set(
        ri.billItemId,
        (returnedQtyByBillItem.get(ri.billItemId) ?? 0) + ri.qty,
      );
    }

    const custMap = new Map(allCustomers.map((c) => [c.id, c]));
    const q = query.trim().toLowerCase();

    const bundles: BillSearchBundle[] = [];
    for (const bill of bills) {
      const items = itemsByBill.get(bill.id) ?? [];
      const billReturns = returnsByBill.get(bill.id) ?? [];

      if (filter === 'void' && bill.status !== 'void') continue;
      if (filter === 'has_returns' && billReturns.length === 0) continue;

      const cust = bill.customerId ? custMap.get(bill.customerId) : undefined;
      if (q) {
        const matchesBill =
          bill.billNo.toLowerCase().includes(q) ||
          bill.publicToken.toLowerCase().includes(q) ||
          String(paiseToRupees(bill.totalPaise)).includes(q) ||
          (cust?.phone?.toLowerCase().includes(q) ?? false) ||
          (cust?.name?.toLowerCase().includes(q) ?? false) ||
          items.some((i) => i.nameSnapshot.toLowerCase().includes(q));
        if (!matchesBill) continue;
      }

      const alreadyReturnedByItemId: Record<string, number> = {};
      for (const bi of items) {
        alreadyReturnedByItemId[bi.id] = returnedQtyByBillItem.get(bi.id) ?? 0;
      }

      bundles.push({
        bill,
        items,
        returns: billReturns,
        alreadyReturnedByItemId,
        customerPhone: cust?.phone,
        customerName: cust?.name ?? undefined,
      });
      if (!q && bundles.length >= 30) break;
    }

    return bundles;
  },

  async processReturn(input: ProcessReturnInput): Promise<LocalReturn> {
    const returnId = input.id ?? generateUuidV7();
    const existingReturn = await db.returns.get(returnId);
    if (existingReturn) return existingReturn;

    const bill = await db.bills.get(input.billId);
    if (!bill || bill.businessId !== input.businessId) {
      throw new Error('returns.errors.billNotFound');
    }
    if (bill.status === 'void') {
      throw new Error('returns.errors.alreadyVoid');
    }
    const cleanItems = input.items.filter((i) => i.qty > 0);
    if (cleanItems.length === 0) {
      throw new Error('returns.errors.noItems');
    }
    if (!input.reason.trim()) {
      throw new Error('returns.errors.reasonRequired');
    }
    if ((input.refundMethod === 'credit' || input.refundMethod === 'coins') && !bill.customerId) {
      throw new Error('returns.errors.creditRequiresCustomer');
    }

    const [billItems, prevReturnItems, coinEntries] = await Promise.all([
      db.billItems.where('billId').equals(bill.id).toArray(),
      db.returnItems.where('businessId').equals(input.businessId).toArray(),
      db.coinLedger.where('billId').equals(bill.id).toArray(),
    ]);

    const returnedByItem = new Map<string, number>();
    for (const ri of prevReturnItems) {
      returnedByItem.set(ri.billItemId, (returnedByItem.get(ri.billItemId) ?? 0) + ri.qty);
    }

    const earnedOnBill = coinEntries
      .filter((c) => c.type === 'earn')
      .reduce((sum, c) => sum + c.coins, 0);
    const redeemedOnBill = Math.abs(
      coinEntries.filter((c) => c.type === 'redeem').reduce((sum, c) => sum + c.coins, 0),
    );

    const preview = calculateReturnPreview({
      billSubtotalAfterLineDiscountsPaise: Math.max(
        0,
        bill.subtotalPaise - bill.itemDiscountPaise,
      ),
      billDiscountPaise: bill.billDiscountPaise,
      coinDiscountPaise: bill.coinDiscountPaise,
      billTotalPaise: bill.totalPaise,
      earnedCoinsOnBill: earnedOnBill,
      redeemedCoinsOnBill: redeemedOnBill,
      lines: billItems.map((bi) => ({
        billItemId: bi.id,
        variantId: bi.variantId,
        soldQty: bi.qty,
        alreadyReturnedQty: returnedByItem.get(bi.id) ?? 0,
        lineTotalPaise: bi.lineTotalPaise,
      })),
      requests: cleanItems.map((i) => ({ billItemId: i.billItemId, returnQty: i.qty })),
    });

    const explicitSum = cleanItems.every((i) => typeof i.refundPaise === 'number')
      ? cleanItems.reduce((s, i) => s + (i.refundPaise ?? 0), 0)
      : null;
    const refundPaise = explicitSum !== null ? explicitSum : preview.refundPaise;
    const now = new Date().toISOString();

    const returnRow: LocalReturn = {
      id: returnId,
      businessId: input.businessId,
      originalBillId: bill.id,
      refundMethod: input.refundMethod,
      refundPaise,
      reason: input.reason.trim(),
      approvedBy: input.approvedBy,
      exchangeBillId: input.exchangeBillId ?? null,
      createdBy: input.userId,
      createdAt: now,
      updatedAt: now,
    };

    const returnItemRows: LocalReturnItem[] = cleanItems.map((item) => ({
      id: generateUuidV7(),
      returnId,
      businessId: input.businessId,
      billItemId: item.billItemId,
      variantId: item.variantId,
      qty: item.qty,
      refundPaise: item.refundPaise ?? preview.lineRefundsPaise[item.billItemId] ?? 0,
      restock: item.restock,
      damaged: item.damaged,
      createdAt: now,
      updatedAt: now,
    }));

    const stockRows: LocalStockMovement[] = cleanItems.map((item) => ({
      id: generateUuidV7(),
      businessId: input.businessId,
      variantId: item.variantId,
      qtyDelta: item.restock && !item.damaged ? item.qty : 0,
      reason: item.damaged || !item.restock ? 'damage' : 'return',
      refId: returnId,
      note:
        item.damaged || !item.restock
          ? `Damaged return ${bill.billNo} (qty ${item.qty})`
          : `Return ${bill.billNo}`,
      createdBy: input.userId,
      deviceId: null,
      createdAt: now,
      updatedAt: now,
    }));

    await db.transaction(
      'rw',
      [
        db.bills,
        db.returns,
        db.returnItems,
        db.stockMovements,
        db.payments,
        db.coinLedger,
        db.creditLedger,
        db.auditLog,
        db.outbox,
      ],
      async () => {
        if (preview.overReturnDetected && !bill.needsReview) {
          const flaggedBill: LocalBill = { ...bill, needsReview: true, updatedAt: now };
          await db.bills.put(flaggedBill);
          await enqueueOutbox(
            db,
            'bills',
            'upsert',
            flaggedBill.id,
            flaggedBill as unknown as Record<string, unknown>,
          );
        }

        await db.returns.put(returnRow);
        await enqueueOutbox(
          db,
          'returns',
          'insert',
          returnRow.id,
          returnRow as unknown as Record<string, unknown>,
        );

        for (const ri of returnItemRows) {
          await db.returnItems.put(ri);
          await enqueueOutbox(
            db,
            'return_items',
            'insert',
            ri.id,
            ri as unknown as Record<string, unknown>,
          );
        }

        for (const sm of stockRows) {
          await db.stockMovements.put(sm);
          await enqueueOutbox(
            db,
            'stock_movements',
            'insert',
            sm.id,
            sm as unknown as Record<string, unknown>,
          );
        }

        if ((input.refundMethod === 'cash' || input.refundMethod === 'upi') && refundPaise > 0) {
          const refundPay: LocalPayment = {
            id: generateUuidV7(),
            billId: bill.id,
            businessId: input.businessId,
            method: input.refundMethod,
            amountPaise: -refundPaise,
            reference: `Refund ${returnId.slice(0, 8)}`,
            createdAt: now,
            updatedAt: now,
          };
          await db.payments.put(refundPay);
          await enqueueOutbox(
            db,
            'payments',
            'insert',
            refundPay.id,
            refundPay as unknown as Record<string, unknown>,
          );
        }

        if (bill.customerId) {
          const netCoinReverse = preview.redeemedCoinsRestored - preview.earnedCoinsReversed;
          if (netCoinReverse !== 0) {
            const revCoin: LocalCoinLedger = {
              id: generateUuidV7(),
              orgId: input.orgId,
              customerId: bill.customerId,
              businessId: input.businessId,
              billId: bill.id,
              type: 'reverse',
              coins: netCoinReverse,
              note: `Return ${bill.billNo}`,
              createdBy: input.userId,
              createdAt: now,
              updatedAt: now,
            };
            await db.coinLedger.put(revCoin);
            await enqueueOutbox(
              db,
              'coin_ledger',
              'insert',
              revCoin.id,
              revCoin as unknown as Record<string, unknown>,
            );
          }

          if (input.refundMethod === 'coins' && refundPaise >= 100) {
            const refundCoins = Math.floor(refundPaise / 100);
            const coinRefundRow: LocalCoinLedger = {
              id: generateUuidV7(),
              orgId: input.orgId,
              customerId: bill.customerId,
              businessId: input.businessId,
              billId: bill.id,
              type: 'adjust',
              coins: refundCoins,
              note: `Refund as coins ${bill.billNo}`,
              createdBy: input.userId,
              createdAt: now,
              updatedAt: now,
            };
            await db.coinLedger.put(coinRefundRow);
            await enqueueOutbox(
              db,
              'coin_ledger',
              'insert',
              coinRefundRow.id,
              coinRefundRow as unknown as Record<string, unknown>,
            );
          }

          if (input.refundMethod === 'credit' && refundPaise > 0) {
            const cred: LocalCreditLedger = {
              id: generateUuidV7(),
              orgId: input.orgId,
              customerId: bill.customerId,
              businessId: input.businessId,
              type: 'payment',
              amountPaise: refundPaise,
              billId: bill.id,
              note: `Return credit ${bill.billNo}`,
              createdBy: input.userId,
              createdAt: now,
              updatedAt: now,
            };
            await db.creditLedger.put(cred);
            await enqueueOutbox(
              db,
              'credit_ledger',
              'insert',
              cred.id,
              cred as unknown as Record<string, unknown>,
            );
          }
        }

        const audit: LocalAuditLog = {
          id: generateUuidV7(),
          orgId: input.orgId,
          businessId: input.businessId,
          actor: input.approvedBy ?? input.userId,
          action: 'bill_return',
          entity: 'returns',
          entityId: returnId,
          meta: {
            billNo: bill.billNo,
            refundPaise,
            refundMethod: input.refundMethod,
            overReturnDetected: preview.overReturnDetected,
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
      },
    );

    return returnRow;
  },

  async voidBill(params: {
    orgId: string;
    businessId: string;
    billId: string;
    reason: string;
    userId: string;
    sameDayOnly?: boolean;
  }): Promise<void> {
    const bill = await db.bills.get(params.billId);
    if (!bill || bill.businessId !== params.businessId) {
      throw new Error('returns.errors.billNotFound');
    }
    if (bill.status === 'void') {
      throw new Error('returns.errors.alreadyVoid');
    }
    if (!params.reason.trim()) {
      throw new Error('returns.errors.reasonRequired');
    }

    const existingReturns = await db.returns.where('originalBillId').equals(bill.id).count();
    if (existingReturns > 0) {
      throw new Error('returns.errors.voidBlockedHasReturns');
    }

    if (params.sameDayOnly !== false) {
      const billDay = bill.createdAt.slice(0, 10);
      const todayDay = new Date().toISOString().slice(0, 10);
      if (billDay !== todayDay) {
        throw new Error('returns.errors.voidSameDayOnly');
      }
    }

    const now = new Date().toISOString();
    const [items, payments, coinEntries, creditEntries] = await Promise.all([
      db.billItems.where('billId').equals(bill.id).toArray(),
      db.payments.where('billId').equals(bill.id).toArray(),
      db.coinLedger.where('billId').equals(bill.id).toArray(),
      db.creditLedger.where('billId').equals(bill.id).toArray(),
    ]);

    const earnedOnBill = coinEntries
      .filter((c) => c.type === 'earn')
      .reduce((sum, c) => sum + c.coins, 0);
    const redeemedOnBill = Math.abs(
      coinEntries.filter((c) => c.type === 'redeem').reduce((sum, c) => sum + c.coins, 0),
    );
    const reversal = calculateReversalCoins({
      earnedCoinsOnBill: earnedOnBill,
      redeemedCoinsOnBill: redeemedOnBill,
    });

    await db.transaction(
      'rw',
      [
        db.bills,
        db.stockMovements,
        db.payments,
        db.coinLedger,
        db.creditLedger,
        db.auditLog,
        db.outbox,
      ],
      async () => {
        const updatedBill: LocalBill = { ...bill, status: 'void', updatedAt: now };
        await db.bills.put(updatedBill);
        await enqueueOutbox(
          db,
          'bills',
          'upsert',
          updatedBill.id,
          updatedBill as unknown as Record<string, unknown>,
        );

        for (const item of items) {
          const mov: LocalStockMovement = {
            id: generateUuidV7(),
            businessId: params.businessId,
            variantId: item.variantId,
            qtyDelta: item.qty,
            reason: 'return',
            refId: bill.id,
            note: `Void ${bill.billNo}`,
            createdBy: params.userId,
            deviceId: null,
            createdAt: now,
            updatedAt: now,
          };
          await db.stockMovements.put(mov);
          await enqueueOutbox(
            db,
            'stock_movements',
            'insert',
            mov.id,
            mov as unknown as Record<string, unknown>,
          );
        }

        for (const pay of payments) {
          if (pay.amountPaise <= 0 || (pay.method !== 'cash' && pay.method !== 'upi')) continue;
          const revPay: LocalPayment = {
            id: generateUuidV7(),
            billId: bill.id,
            businessId: params.businessId,
            method: pay.method,
            amountPaise: -pay.amountPaise,
            reference: `Void ${bill.billNo}`,
            createdAt: now,
            updatedAt: now,
          };
          await db.payments.put(revPay);
          await enqueueOutbox(
            db,
            'payments',
            'insert',
            revPay.id,
            revPay as unknown as Record<string, unknown>,
          );
        }

        for (const cred of creditEntries) {
          if (cred.type !== 'charge' || !bill.customerId) continue;
          const revCred: LocalCreditLedger = {
            id: generateUuidV7(),
            orgId: params.orgId,
            customerId: bill.customerId,
            businessId: params.businessId,
            type: 'payment',
            amountPaise: cred.amountPaise,
            billId: bill.id,
            note: `Void ${bill.billNo}`,
            createdBy: params.userId,
            createdAt: now,
            updatedAt: now,
          };
          await db.creditLedger.put(revCred);
          await enqueueOutbox(
            db,
            'credit_ledger',
            'insert',
            revCred.id,
            revCred as unknown as Record<string, unknown>,
          );
        }

        if (bill.customerId && reversal.netDelta !== 0) {
          const revCoin: LocalCoinLedger = {
            id: generateUuidV7(),
            orgId: params.orgId,
            customerId: bill.customerId,
            businessId: params.businessId,
            billId: bill.id,
            type: 'reverse',
            coins: reversal.netDelta,
            note: `Void ${bill.billNo}`,
            createdBy: params.userId,
            createdAt: now,
            updatedAt: now,
          };
          await db.coinLedger.put(revCoin);
          await enqueueOutbox(
            db,
            'coin_ledger',
            'insert',
            revCoin.id,
            revCoin as unknown as Record<string, unknown>,
          );
        }

        const audit: LocalAuditLog = {
          id: generateUuidV7(),
          orgId: params.orgId,
          businessId: params.businessId,
          actor: params.userId,
          action: 'bill_voided',
          entity: 'bills',
          entityId: bill.id,
          meta: { billNo: bill.billNo, reason: params.reason },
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
      },
    );
  },
};
