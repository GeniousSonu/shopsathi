import { formatBillNumber, generateUuidV7 } from '@tillivo/shared';
import type { Table } from 'dexie';
import type { OutboxEntry, TillivoDB, SyncTableName } from '../../lib/db';
import { scheduleSilentSync } from './silentSync';

const APPEND_ONLY_TABLES = new Set<SyncTableName>([
  'stock_movements',
  'bills',
  'bill_items',
  'payments',
  'coin_ledger',
  'credit_ledger',
  'returns',
  'return_items',
  'audit_log',
]);

const SYNC_ORDER: SyncTableName[] = [
  'businesses',
  'categories',
  'devices',
  'product_images',
  'business_vocab',
  'products',
  'variants',
  'customers',
  'bills',
  'bill_items',
  'payments',
  'stock_movements',
  'coin_ledger',
  'credit_ledger',
  'returns',
  'return_items',
  'audit_log',
];

export interface SyncPushItem {
  id: string;
  table: SyncTableName;
  op: 'upsert' | 'insert';
  rowId: string;
  payload: Record<string, unknown>;
}

export interface SyncPushResult {
  ackedIds: string[];
  failed: Array<{ id: string; error: string; permanent: boolean }>;
}

export interface SyncTransport {
  push(items: SyncPushItem[]): Promise<SyncPushResult>;
  pull(table: SyncTableName, sinceIso: string | null): Promise<Array<Record<string, unknown>>>;
}

function getDexieTable(
  database: TillivoDB,
  table: SyncTableName,
): Table<Record<string, unknown>, string> {
  const map: Record<SyncTableName, Table<unknown, string>> = {
    businesses: database.businesses,
    categories: database.categories,
    devices: database.devices,
    product_images: database.productImages,
    business_vocab: database.businessVocab,
    products: database.products,
    variants: database.variants,
    stock_movements: database.stockMovements,
    customers: database.customers,
    bills: database.bills,
    bill_items: database.billItems,
    payments: database.payments,
    coin_ledger: database.coinLedger,
    credit_ledger: database.creditLedger,
    returns: database.returns,
    return_items: database.returnItems,
    audit_log: database.auditLog,
  };
  return map[table] as Table<Record<string, unknown>, string>;
}

export async function enqueueOutbox(
  database: TillivoDB,
  table: SyncTableName,
  op: 'upsert' | 'insert',
  rowId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const now = new Date().toISOString();
  const entry: OutboxEntry = {
    id: generateUuidV7(),
    table,
    op,
    rowId,
    payload,
    status: 'pending',
    attempts: 0,
    nextRetryAt: now,
    lastError: null,
    createdAt: now,
  };
  await database.outbox.put(entry);
  scheduleSilentSync(300);
}

export function computeBackoffMs(attempts: number): number {
  const maxMs = 5 * 60 * 1000; // 5 minutes per ARCHITECTURE §3.2
  return Math.min(maxMs, 1000 * Math.pow(2, Math.max(0, attempts)));
}

export async function pushOutbox(
  database: TillivoDB,
  transport: SyncTransport,
  nowMs = Date.now(),
): Promise<{ pushed: number; failed: number; retried: number }> {
  const nowIso = new Date(nowMs).toISOString();
  const pending = await database.outbox
    .where('status')
    .equals('pending')
    .filter((item) => item.nextRetryAt <= nowIso)
    .sortBy('createdAt');

  if (pending.length === 0) {
    return { pushed: 0, failed: 0, retried: 0 };
  }

  // Sort parents before children using SYNC_ORDER
  const orderIndex = new Map(SYNC_ORDER.map((t, idx) => [t, idx]));
  pending.sort((a, b) => {
    const diff = (orderIndex.get(a.table) ?? 99) - (orderIndex.get(b.table) ?? 99);
    return diff !== 0 ? diff : a.createdAt.localeCompare(b.createdAt);
  });

  const result = await transport.push(
    pending.map((p) => ({
      id: p.id,
      table: p.table,
      op: p.op,
      rowId: p.rowId,
      payload: p.payload,
    })),
  );

  const ackSet = new Set(result.ackedIds);
  let pushed = 0;
  let failed = 0;
  let retried = 0;

  await database.transaction('rw', database.outbox, async () => {
    for (const id of ackSet) {
      await database.outbox.update(id, { status: 'done', lastError: null });
      pushed++;
    }
    for (const errItem of result.failed) {
      const existing = pending.find((p) => p.id === errItem.id);
      if (!existing) continue;
      if (errItem.permanent) {
        await database.outbox.update(errItem.id, {
          status: 'failed',
          attempts: existing.attempts + 1,
          lastError: errItem.error,
        });
        failed++;
      } else {
        const nextAttempts = existing.attempts + 1;
        const nextRetryAt = new Date(nowMs + computeBackoffMs(nextAttempts)).toISOString();
        await database.outbox.update(errItem.id, {
          attempts: nextAttempts,
          nextRetryAt,
          lastError: errItem.error,
        });
        retried++;
      }
    }
  });

  return { pushed, failed, retried };
}

export async function pullChanges(
  database: TillivoDB,
  transport: SyncTransport,
): Promise<{ pulled: number }> {
  let pulled = 0;

  for (const table of SYNC_ORDER) {
    const state = await database.syncState.get(table);
    const rows = await transport.pull(table, state?.lastPulledAt ?? null);
    if (rows.length === 0) continue;

    const localTable = getDexieTable(database, table);
    const isAppendOnly = APPEND_ONLY_TABLES.has(table);
    let maxUpdatedAt = state?.lastPulledAt ?? '';

    await database.transaction(
      'rw',
      [localTable, database.auditLog, database.syncState],
      async () => {
        for (const remote of rows) {
          const id = String(remote.id);
          const remoteUpdatedAt = String(remote.updatedAt ?? remote.updated_at ?? '');
          if (remoteUpdatedAt > maxUpdatedAt) {
            maxUpdatedAt = remoteUpdatedAt;
          }

          const local = await localTable.get(id);
          if (!local) {
            await localTable.put(remote);
            pulled++;
            continue;
          }

          if (isAppendOnly) {
            // Append-only records never conflict or overwrite (PRD 6.2)
            continue;
          }

          const localUpdatedAt = String(local.updatedAt ?? local.updated_at ?? '');
          if (remoteUpdatedAt > localUpdatedAt) {
            if (
              table === 'variants' &&
              (local.pricePaise !== remote.pricePaise || local.mrpPaise !== remote.mrpPaise)
            ) {
              await database.auditLog.put({
                id: generateUuidV7(),
                orgId: String(remote.orgId ?? ''),
                businessId: String(remote.businessId ?? ''),
                actor: 'sync',
                action: 'price_conflict_lww',
                entity: 'variants',
                entityId: id,
                meta: {
                  localPricePaise: local.pricePaise,
                  remotePricePaise: remote.pricePaise,
                },
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              });
            }
            await localTable.put(remote);
            pulled++;
          }
        }

        if (maxUpdatedAt) {
          await database.syncState.put({ table, lastPulledAt: maxUpdatedAt });
        }
      },
    );
  }

  return { pulled };
}

export async function ensureDeviceAndNextBillNo(
  database: TillivoDB,
  businessId: string,
  businessCode: string,
  deviceCode = 'D1',
): Promise<{ deviceId: string; billNo: string }> {
  return database.transaction('rw', database.devices, async () => {
    const existing = await database.devices
      .where('businessId')
      .equals(businessId)
      .filter((d) => d.code === deviceCode)
      .first();

    const now = new Date().toISOString();
    if (!existing) {
      const id = generateUuidV7();
      await database.devices.put({
        id,
        businessId,
        name: `Device ${deviceCode}`,
        code: deviceCode,
        lastSequence: 1,
        createdAt: now,
        updatedAt: now,
      });
      return {
        deviceId: id,
        billNo: formatBillNumber(businessCode, deviceCode, 1),
      };
    }

    const nextSeq = existing.lastSequence + 1;
    await database.devices.update(existing.id, {
      lastSequence: nextSeq,
      updatedAt: now,
    });
    return {
      deviceId: existing.id,
      billNo: formatBillNumber(businessCode, existing.code, nextSeq),
    };
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }
  return false;
}

export async function getUnsyncedStats(database: TillivoDB): Promise<{
  pendingCount: number;
  failedCount: number;
  hasOldUnsynced: boolean;
}> {
  const [pending, failedCount] = await Promise.all([
    database.outbox.where('status').equals('pending').toArray(),
    database.outbox.where('status').equals('failed').count(),
  ]);
  const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const hasOldUnsynced = pending.some((item) => item.createdAt < cutoffIso);
  return {
    pendingCount: pending.length,
    failedCount,
    hasOldUnsynced,
  };
}
