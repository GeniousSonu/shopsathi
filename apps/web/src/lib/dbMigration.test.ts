import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { TillivoDB } from './db';
import { migrateLegacyLocalData } from './dbMigration';

const LEGACY_DB = ['shop', 'sathi_local'].join('');
const LEGACY_LANG = ['shop', 'sathi_language'].join('');

describe('migrateLegacyLocalData', () => {
  beforeEach(async () => {
    await Dexie.delete(LEGACY_DB);
    await Dexie.delete('tillivo_local');
    localStorage.clear();
  });

  it('copies all legacy tables including unsynced outbox and migrates language key', async () => {
    localStorage.setItem(LEGACY_LANG, 'hi');

    const legacy = new TillivoDB(LEGACY_DB);
    await legacy.open();
    await legacy.bills.put({
      id: 'bill-legacy-1',
      businessId: 'biz-1',
      billNo: 'SH1-D1-000001',
      deviceId: 'dev-1',
      customerId: null,
      subtotalPaise: 60000,
      itemDiscountPaise: 0,
      billDiscountPaise: 0,
      coinRedeemed: 0,
      coinDiscountPaise: 0,
      roundOffPaise: 0,
      totalPaise: 60000,
      status: 'completed',
      approvedBy: null,
      publicToken: 'tok-legacy-123456',
      createdBy: 'u-1',
      createdAt: '2026-12-07T00:00:00.000Z',
      updatedAt: '2026-12-07T00:00:00.000Z',
    });
    await legacy.outbox.put({
      id: 'outbox-legacy-1',
      table: 'bills',
      op: 'upsert',
      rowId: 'bill-legacy-1',
      payload: { id: 'bill-legacy-1' },
      status: 'pending',
      attempts: 0,
      nextRetryAt: '2026-12-07T00:00:00.000Z',
      lastError: null,
      createdAt: '2026-12-07T00:00:00.000Z',
    });
    legacy.close();

    const target = new TillivoDB('tillivo_local');
    const migrated = await migrateLegacyLocalData(target);
    expect(migrated).toBe(true);

    expect(localStorage.getItem('tillivo_language')).toBe('hi');
    expect(localStorage.getItem(LEGACY_LANG)).toBeNull();

    expect(await target.bills.count()).toBe(1);
    expect(await target.outbox.count()).toBe(1);
    expect((await target.outbox.get('outbox-legacy-1'))?.status).toBe('pending');
    expect(await Dexie.exists(LEGACY_DB)).toBe(false);

    target.close();
  });
});
