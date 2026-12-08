import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVER_TABLE_COLUMNS, SYNCED_TABLES } from './generatedSchema.js';
import {
  DEXIE_FIELDS_BY_TABLE,
  LOCAL_ONLY_FIELDS,
  fromServerRow,
  mapClientFieldToServerColumn,
  normalizeStockReason,
  toServerRow,
} from './syncMapper.js';
import {
  SyncProductSchema,
  SyncStockMovementSchema,
  SyncVariantSchema,
} from './syncSchemas.js';

describe('syncMapper & schema single source of truth', () => {
  it('matches SERVER_TABLE_COLUMNS against generated database.types.ts for every synced table', () => {
    const dbTypesPath = path.resolve(__dirname, 'database.types.ts');
    const dbTypesSrc = fs.readFileSync(dbTypesPath, 'utf8');

    for (const table of SYNCED_TABLES) {
      const re = new RegExp(`\\n\\s{6}${table}: \\{[\\s\\S]*?Row: \\{([\\s\\S]*?)\\n\\s{8}\\}`);
      const m = dbTypesSrc.match(re);
      expect(m, `Missing table ${table} in database.types.ts`).toBeTruthy();
      const dbCols = [...m![1]!.matchAll(/^\s{10}([a-z0-9_]+):/gm)]
        .map((x) => x[1]!)
        .filter((c) => c !== 'sync_seq')
        .sort();
      const genCols = [...SERVER_TABLE_COLUMNS[table]].sort();
      expect(genCols, `Column mismatch for ${table}`).toEqual(dbCols);
    }
  });

  it('maps every Dexie field to a server column or explicit localOnly list', () => {
    for (const table of SYNCED_TABLES) {
      const serverCols = new Set(SERVER_TABLE_COLUMNS[table]);
      const localOnly = new Set(LOCAL_ONLY_FIELDS[table]);
      for (const field of DEXIE_FIELDS_BY_TABLE[table]) {
        if (localOnly.has(field)) continue;
        const mappedCol = mapClientFieldToServerColumn(table, field);
        expect(
          serverCols.has(mappedCol),
          `${table}.${field} -> ${mappedCol} is neither in SERVER_TABLE_COLUMNS nor LOCAL_ONLY_FIELDS`,
        ).toBe(true);
      }
    }
  });

  it('converts camelCase product, variant, and legacy kind stock_movement rows cleanly', () => {
    const now = '2026-12-08T00:00:00.000Z';
    const prod = toServerRow('products', {
      id: '11111111-1111-4111-8111-111111111111',
      businessId: '22222222-2222-4222-8222-222222222222',
      categoryId: null,
      name: 'Sandal',
      brand: 'Bata',
      imageDataUrl: null,
      quickSell: true,
      active: true,
      extraClientFlag: 'drop-me',
      createdAt: now,
      updatedAt: now,
    });
    expect(SyncProductSchema.parse(prod)).toMatchObject({
      business_id: '22222222-2222-4222-8222-222222222222',
      quick_sell: true,
      image_path: null,
    });
    expect('extraClientFlag' in prod).toBe(false);

    const variant = toServerRow('variants', {
      id: '33333333-3333-4333-8333-333333333333',
      productId: '11111111-1111-4111-8111-111111111111',
      businessId: '22222222-2222-4222-8222-222222222222',
      sku: '',
      barcode: 'SS1001',
      attributes: { size: '8' },
      mrpPaise: 59900,
      pricePaise: 49900,
      minPricePaise: 40000,
      costPaise: 30000,
      reorderLevel: 5,
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    expect(SyncVariantSchema.parse(variant).sku).toBe('SS1001');

    const mov = toServerRow('stock_movements', {
      id: '44444444-4444-4444-8444-444444444444',
      businessId: '22222222-2222-4222-8222-222222222222',
      variantId: '33333333-3333-4333-8333-333333333333',
      qtyDelta: 10,
      kind: 'adjustment',
      refId: null,
      note: 'Count fix',
      createdBy: '55555555-5555-4555-8555-555555555555',
      deviceId: null,
      createdAt: now,
      updatedAt: now,
    });
    expect(SyncStockMovementSchema.parse(mov).reason).toBe('adjust');
    expect('kind' in mov).toBe(false);

    expect(normalizeStockReason('opening')).toEqual({ reason: 'opening', unmapped: null });
    expect(normalizeStockReason('mystery_reason')).toEqual({
      reason: 'adjust',
      unmapped: 'mystery_reason',
    });

    const roundTrip = fromServerRow('products', prod);
    expect(roundTrip.businessId).toBe('22222222-2222-4222-8222-222222222222');
    expect(roundTrip.quickSell).toBe(true);
  });
});

