import { calculateReversalCoins, generateUuidV7 } from '@shopsathi/shared';
import {
  db,
  type LocalAuditLog,
  type LocalBill,
  type LocalBillItem,
  type LocalCoinLedger,
  type LocalCreditLedger,
  type LocalReturn,
  type LocalReturnItem,
  type LocalStockMovement,
} from '../../lib/db';
import { enqueueOutbox } from '../sync/syncEngine';

export interface ReturnItemSelection {
  billItemId: string;
  variantId: string;
  qty: number;
  refundPaise: number;
  restock: boolean;
  damaged: boolean;
}

export interface ProcessReturnInput {
  orgId: string;
  businessId: string;
  billId: string;
  items: ReturnItemSelection[];
  refundMethod: 'cash' | 'upi' | 'coins' | 'credit';
  reason: string;
  approvedBy: string | null;
  userId: string;
}

export const returnRepo = {
  async searchBills(
    businessId: string,
    query = '',
  ): Promise<Array<{ bill: LocalBill; items: LocalBillItem[] }>> {
    const bills = await db.bills
      .where('businessId')
      .equals(businessId)
      .reverse()
      .sortBy('createdAt');
    const q = query.trim().toLowerCase();
    const filtered = q
      ? bills.filter(
          (b) => b.billNo.toLowerCase().includes(q) || b.publicToken.toLowerCase().includes(q),
        )
      : bills.slice(0, 20);

    const results: Array<{ bill: LocalBill; items: LocalBillItem[] }> = [];
    for (const bill of filtered) {
      const items = await db.billItems.where('billId').equals(bill.id).toArray();
      results.push({ bill, items });
    }
    return results;
  },

  async processReturn(input: ProcessReturnInput): Promise<LocalReturn> {
    const bill = await db.bills.get(input.billId);
    if (!bill || bill.businessId !== input.businessId) {
      throw new Error('returns.errors.billNotFound');
    }
    if (bill.status === 'void') {
      throw new Error('returns.errors.alreadyVoid');
    }
    if (input.items.length === 0) {
      throw new Error('returns.errors.noItems');
    }

    const now = new Date().toISOString();
    const returnId = generateUuidV7();
    const refundPaise = input.items.reduce((sum, i) => sum + i.refundPaise, 0);

    const returnRow: LocalReturn = {
      id: returnId,
      businessId: input.businessId,
      originalBillId: bill.id,
      refundMethod: input.refundMethod,
      refundPaise,
      reason: input.reason.trim(),
      approvedBy: input.approvedBy,
      createdBy: input.userId,
      createdAt: now,
      updatedAt: now,
    };

    const returnItemRows: LocalReturnItem[] = input.items.map((item) => ({
      id: generateUuidV7(),
      returnId,
      businessId: input.businessId,
      billItemId: item.billItemId,
      variantId: item.variantId,
      qty: item.qty,
      refundPaise: item.refundPaise,
      restock: item.restock,
      damaged: item.damaged,
      createdAt: now,
      updatedAt: now,
    }));

    const stockRows: LocalStockMovement[] = input.items
      .filter((i) => i.restock)
      .map((item) => ({
        id: generateUuidV7(),
        businessId: input.businessId,
        variantId: item.variantId,
        qtyDelta: item.qty,
        reason: 'return',
        refId: returnId,
        note: `Return ${bill.billNo}`,
        createdBy: input.userId,
        deviceId: null,
        createdAt: now,
        updatedAt: now,
      }));

    // Reverse earned coins proportionally (or full if full refund)
    const coinEntries = await db.coinLedger.where('billId').equals(bill.id).toArray();
    const earnedOnBill = coinEntries
      .filter((c) => c.type === 'earn')
      .reduce((sum, c) => sum + c.coins, 0);
    const ratio = bill.totalPaise > 0 ? Math.min(1, refundPaise / bill.totalPaise) : 0;
    const coinsToReverse = Math.round(earnedOnBill * ratio);

    await db.transaction(
      'rw',
      [
        db.returns,
        db.returnItems,
        db.stockMovements,
        db.coinLedger,
        db.creditLedger,
        db.auditLog,
        db.outbox,
      ],
      async () => {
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

        if (bill.customerId && coinsToReverse > 0) {
          const revCoin: LocalCoinLedger = {
            id: generateUuidV7(),
            orgId: input.orgId,
            customerId: bill.customerId,
            businessId: input.businessId,
            billId: bill.id,
            type: 'reverse',
            coins: -coinsToReverse,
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

        if (bill.customerId && input.refundMethod === 'credit' && refundPaise > 0) {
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

        const audit: LocalAuditLog = {
          id: generateUuidV7(),
          orgId: input.orgId,
          businessId: input.businessId,
          actor: input.approvedBy ?? input.userId,
          action: 'bill_return',
          entity: 'returns',
          entityId: returnId,
          meta: { billNo: bill.billNo, refundPaise },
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
  }): Promise<void> {
    const bill = await db.bills.get(params.billId);
    if (!bill || bill.businessId !== params.businessId) {
      throw new Error('returns.errors.billNotFound');
    }
    if (bill.status === 'void') {
      throw new Error('returns.errors.alreadyVoid');
    }

    const now = new Date().toISOString();
    const [items, coinEntries] = await Promise.all([
      db.billItems.where('billId').equals(bill.id).toArray(),
      db.coinLedger.where('billId').equals(bill.id).toArray(),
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
      [db.bills, db.stockMovements, db.coinLedger, db.auditLog, db.outbox],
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
