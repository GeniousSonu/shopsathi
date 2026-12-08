import { describe, expect, it } from 'vitest';
import { toServerRow } from '@tillivo/shared';
import { TillivoDB, getOrgDbName } from '../../lib/db';
import { classifySyncError, consumeResetNotice, requeueQuarantinedRows } from './silentSync';

describe('silentSync, error classification, and stuck-row recovery', () => {
  it('generates distinct IndexedDB names per org', () => {
    const a = getOrgDbName('org-alpha-1');
    const b = getOrgDbName('org-beta-2');
    expect(a).toBe('tillivo_org_org-alpha-1');
    expect(b).toBe('tillivo_org_org-beta-2');
    expect(a).not.toBe(b);
  });

  it('consumes reset notice from sessionStorage once', () => {
    sessionStorage.setItem('tillivo:reset_notice', '1');
    expect(consumeResetNotice()).toBe(true);
    expect(consumeResetNotice()).toBe(false);
  });

  it('classifies environment, permission, and data errors accurately', () => {
    expect(classifySyncError('42703', 'column "kind" does not exist', 'owner').kind).toBe(
      'environment',
    );
    expect(classifySyncError('42P01', 'relation does not exist', 'cashier').kind).toBe(
      'environment',
    );
    expect(classifySyncError('42501', 'new row violates row-level security', 'owner').kind).toBe(
      'permission_bug',
    );
    expect(classifySyncError('42501', 'new row violates row-level security', 'cashier')).toEqual({
      kind: 'permission_denied',
      code: 'PERMISSION_DENIED',
    });
    expect(classifySyncError('23505', 'duplicate key', 'owner')).toEqual({
      kind: 'data',
      code: 'S-23505',
    });
  });

  it('recovers the 3 quarantined rows (product, variant, legacy kind stock_movement)', async () => {
    const testDb = new TillivoDB(`test_recover_${Date.now()}`);
    const now = '2026-12-08T00:00:00.000Z';
    const bizId = '11111111-1111-4111-8111-111111111111';
    const prodId = '22222222-2222-4222-8222-222222222222';
    const varId = '33333333-3333-4333-8333-333333333333';
    const movId = '44444444-4444-4444-8444-444444444444';

    await testDb.outbox.bulkPut([
      {
        id: 'ob-1',
        table: 'products',
        op: 'upsert',
        rowId: prodId,
        payload: {
          id: prodId,
          businessId: bizId,
          name: 'Stuck Sandal',
          quickSell: true,
          active: true,
          createdAt: now,
          updatedAt: now,
        },
        createdAt: now,
        attempts: 1,
        nextRetryAt: now,
        status: 'failed',
        lastError: 'new row violates row-level security policy for table "products"',
      },
      {
        id: 'ob-2',
        table: 'variants',
        op: 'upsert',
        rowId: varId,
        payload: {
          id: varId,
          productId: prodId,
          businessId: bizId,
          sku: 'S1',
          barcode: 'S1',
          attributes: {},
          mrpPaise: 50000,
          pricePaise: 45000,
          minPricePaise: 40000,
          costPaise: 30000,
          reorderLevel: 5,
          active: true,
          createdAt: now,
          updatedAt: now,
        },
        createdAt: now,
        attempts: 1,
        nextRetryAt: now,
        status: 'failed',
        lastError: 'new row violates row-level security policy for table "variants"',
      },
      {
        id: 'ob-3',
        table: 'stock_movements',
        op: 'insert',
        rowId: movId,
        payload: {
          id: movId,
          businessId: bizId,
          variantId: varId,
          qtyDelta: 10,
          kind: 'opening',
          refId: null,
          note: 'Open',
          createdBy: '55555555-5555-4555-8555-555555555555',
          deviceId: null,
          createdAt: now,
          updatedAt: now,
        },
        createdAt: now,
        attempts: 1,
        nextRetryAt: now,
        status: 'failed',
        lastError: 'column "kind" of relation "stock_movements" does not exist',
      },
    ]);

    await testDb.quarantine.bulkPut([
      {
        id: 'ob-1',
        table: 'products',
        rowId: prodId,
        reason: 'new row violates row-level security policy for table "products"',
        payload: {},
        createdAt: now,
      },
      {
        id: 'ob-2',
        table: 'variants',
        rowId: varId,
        reason: 'new row violates row-level security policy for table "variants"',
        payload: {},
        createdAt: now,
      },
      {
        id: 'ob-3',
        table: 'stock_movements',
        rowId: movId,
        reason: 'column "kind" of relation "stock_movements" does not exist',
        payload: {},
        createdAt: now,
      },
    ]);

    const requeued = await requeueQuarantinedRows(testDb);
    expect(requeued).toBe(3);
    expect(await testDb.quarantine.count()).toBe(0);

    const pending = await testDb.outbox.where('status').equals('pending').toArray();
    expect(pending.length).toBe(3);
    const serverMov = toServerRow('stock_movements', pending.find((p) => p.id === 'ob-3')!.payload);
    expect(serverMov.reason).toBe('opening');
    expect('kind' in serverMov).toBe(false);
    await testDb.delete();
  });
});
