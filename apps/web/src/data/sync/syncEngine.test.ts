import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateUuidV7 } from '@shopsathi/shared';
import { ShopSathiDB, type SyncTableName } from '../../lib/db';
import {
  enqueueOutbox,
  ensureDeviceAndNextBillNo,
  pullChanges,
  pushOutbox,
  type SyncPushItem,
  type SyncTransport,
} from './syncEngine';

class InMemoryServerTransport implements SyncTransport {
  store = new Map<SyncTableName, Map<string, Record<string, unknown>>>();

  async push(items: SyncPushItem[]) {
    const ackedIds: string[] = [];
    for (const item of items) {
      let tableMap = this.store.get(item.table);
      if (!tableMap) {
        tableMap = new Map();
        this.store.set(item.table, tableMap);
      }
      // Idempotent upsert by rowId
      if (!tableMap.has(item.rowId) || item.op === 'upsert') {
        tableMap.set(item.rowId, item.payload);
      }
      ackedIds.push(item.id);
    }
    return { ackedIds, failed: [] };
  }

  async pull(table: SyncTableName, sinceIso: string | null) {
    const tableMap = this.store.get(table);
    if (!tableMap) return [];
    const rows = [...tableMap.values()];
    if (!sinceIso) return rows;
    return rows.filter((r) => String(r.updatedAt ?? '') > sinceIso);
  }
}

describe('syncEngine offline convergence', () => {
  let dbA: ShopSathiDB;
  let dbB: ShopSathiDB;
  let server: InMemoryServerTransport;

  beforeEach(async () => {
    dbA = new ShopSathiDB(`test_client_a_${Date.now()}`);
    dbB = new ShopSathiDB(`test_client_b_${Date.now()}`);
    await dbA.open();
    await dbB.open();
    server = new InMemoryServerTransport();
  });

  afterEach(async () => {
    await dbA.delete();
    await dbB.delete();
  });

  it('converges two offline devices with unique bill numbers and zero duplicates on retry', async () => {
    const bizId = generateUuidV7();
    const now1 = '2026-12-07T10:00:00.000Z';
    const now2 = '2026-12-07T10:05:00.000Z';

    // Device A (D1) bills offline
    const seqA = await ensureDeviceAndNextBillNo(dbA, bizId, 'SHO', 'D1');
    expect(seqA.billNo).toBe('SHO-D1-000001');
    const billA = {
      id: generateUuidV7(),
      businessId: bizId,
      billNo: seqA.billNo,
      deviceId: seqA.deviceId,
      customerId: null,
      subtotalPaise: 60000,
      itemDiscountPaise: 0,
      billDiscountPaise: 0,
      coinRedeemed: 0,
      coinDiscountPaise: 0,
      roundOffPaise: 0,
      totalPaise: 60000,
      status: 'completed' as const,
      approvedBy: null,
      publicToken: 'tok_a',
      createdBy: 'u1',
      createdAt: now1,
      updatedAt: now1,
    };
    await dbA.bills.put(billA);
    await enqueueOutbox(dbA, 'bills', 'insert', billA.id, billA);

    // Device B (D2) bills offline
    const seqB = await ensureDeviceAndNextBillNo(dbB, bizId, 'SHO', 'D2');
    expect(seqB.billNo).toBe('SHO-D2-000001');
    const billB = {
      ...billA,
      id: generateUuidV7(),
      billNo: seqB.billNo,
      deviceId: seqB.deviceId,
      publicToken: 'tok_b',
      createdAt: now2,
      updatedAt: now2,
    };
    await dbB.bills.put(billB);
    await enqueueOutbox(dbB, 'bills', 'insert', billB.id, billB);

    // Both sync to server
    const pushA = await pushOutbox(dbA, server);
    expect(pushA.pushed).toBe(1);
    const pushB = await pushOutbox(dbB, server);
    expect(pushB.pushed).toBe(1);

    // Retry push is idempotent (0 pending)
    const retryA = await pushOutbox(dbA, server);
    expect(retryA.pushed).toBe(0);

    // Both pull and converge to the exact same 2 bills
    await pullChanges(dbA, server);
    await pullChanges(dbB, server);

    const billsA = await dbA.bills.toArray();
    const billsB = await dbB.bills.toArray();
    expect(billsA).toHaveLength(2);
    expect(billsB).toHaveLength(2);
    expect(billsA.map((b) => b.billNo).sort()).toEqual(['SHO-D1-000001', 'SHO-D2-000001']);
    expect(billsB.map((b) => b.billNo).sort()).toEqual(['SHO-D1-000001', 'SHO-D2-000001']);
  });

  it('moves permanent errors to failed (needs attention) and applies backoff on transient errors', async () => {
    const failingTransport: SyncTransport = {
      async push(items) {
        return {
          ackedIds: [],
          failed: items.map((item, idx) => ({
            id: item.id,
            error: idx === 0 ? 'Validation failed' : 'Network timeout',
            permanent: idx === 0,
          })),
        };
      },
      async pull() {
        return [];
      },
    };

    await enqueueOutbox(dbA, 'bills', 'insert', 'b1', { id: 'b1' });
    await enqueueOutbox(dbA, 'bills', 'insert', 'b2', { id: 'b2' });

    const res = await pushOutbox(dbA, failingTransport, Date.now() + 1000);
    expect(res).toEqual({ pushed: 0, failed: 1, retried: 1 });

    const failedRows = await dbA.outbox.where('status').equals('failed').toArray();
    expect(failedRows).toHaveLength(1);
    expect(failedRows[0]?.lastError).toBe('Validation failed');
  });
});
