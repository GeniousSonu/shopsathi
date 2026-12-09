import { SERVER_TABLE_COLUMNS, SYNCED_TABLES, type SyncedTableName } from './generatedSchema.js';

export const CLIENT_SCHEMA_VERSION = 1;

export const STOCK_MOVEMENT_REASONS = [
  'opening',
  'purchase',
  'sale',
  'return',
  'adjust',
  'damage',
] as const;

export type StockMovementReason = (typeof STOCK_MOVEMENT_REASONS)[number];

const LEGACY_REASON_MAP: Record<string, StockMovementReason> = {
  opening: 'opening',
  open: 'opening',
  init: 'opening',
  purchase: 'purchase',
  in: 'purchase',
  restock: 'purchase',
  sale: 'sale',
  sold: 'sale',
  out: 'sale',
  return: 'return',
  returned: 'return',
  adjust: 'adjust',
  adjustment: 'adjust',
  manual: 'adjust',
  damage: 'damage',
  damaged: 'damage',
  loss: 'damage',
};

export function normalizeStockReason(raw: unknown): {
  reason: StockMovementReason;
  unmapped: string | null;
} {
  const key = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (key in LEGACY_REASON_MAP) {
    return { reason: LEGACY_REASON_MAP[key]!, unmapped: null };
  }
  return { reason: 'adjust', unmapped: key || '<empty>' };
}

/**
 * Explicit local-only Dexie fields per synced table.
 * Every field on a synced Dexie interface MUST either map to a column in
 * SERVER_TABLE_COLUMNS[table] OR appear here.
 */
export const LOCAL_ONLY_FIELDS: Record<SyncedTableName, readonly string[]> = {
  businesses: [],
  categories: [],
  devices: [],
  product_images: [],
  business_vocab: [],
  products: ['modelNo', 'description'],
  variants: [],
  customers: [],
  bills: [],
  bill_items: [],
  payments: [],
  stock_movements: [],
  coin_ledger: [],
  credit_ledger: [],
  returns: [],
  return_items: [],
  audit_log: [],
};

/**
 * Canonical camelCase fields used by Dexie Local* interfaces for each synced table.
 * Verified by unit tests and `pnpm audit:schema`.
 */
export const DEXIE_FIELDS_BY_TABLE: Record<SyncedTableName, readonly string[]> = {
  businesses: [
    'id',
    'orgId',
    'name',
    'type',
    'code',
    'address',
    'phone',
    'gstin',
    'upiId',
    'receiptFooter',
    'printerPaper',
    'allowNegativeStock',
    'roundOffEnabled',
    'requirePinForRedeem',
    'redeemVerification',
    'verifyCustomerPhone',
    'coinOverride',
    'createdAt',
    'updatedAt',
  ],
  categories: ['id', 'businessId', 'name', 'sortOrder', 'deletedAt', 'createdAt', 'updatedAt'],
  business_vocab: [
    'id',
    'orgId',
    'businessId',
    'kind',
    'value',
    'usesCount',
    'createdAt',
    'updatedAt',
  ],
  devices: ['id', 'businessId', 'name', 'code', 'lastSequence', 'createdAt', 'updatedAt'],
  product_images: [
    'id',
    'orgId',
    'businessId',
    'productId',
    'variantId',
    'path',
    'thumbPath',
    'bytes',
    'width',
    'height',
    'mime',
    'sha256',
    'createdBy',
    'createdAt',
    'updatedAt',
    'status',
  ],
  products: [
    'id',
    'businessId',
    'categoryId',
    'name',
    'brand',
    'imageDataUrl',
    'imageId',
    'quickSell',
    'active',
    'createdAt',
    'updatedAt',
  ],
  variants: [
    'id',
    'productId',
    'businessId',
    'sku',
    'barcode',
    'barcodeNorm',
    'attributes',
    'mrpPaise',
    'pricePaise',
    'minPricePaise',
    'costPaise',
    'reorderLevel',
    'imageId',
    'active',
    'createdAt',
    'updatedAt',
  ],
  customers: [
    'id',
    'orgId',
    'phone',
    'name',
    'whatsappOk',
    'consentAt',
    'verifiedAt',
    'notes',
    'anonymizedAt',
    'createdAt',
    'updatedAt',
  ],
  bills: [
    'id',
    'businessId',
    'billNo',
    'deviceId',
    'customerId',
    'subtotalPaise',
    'itemDiscountPaise',
    'billDiscountPaise',
    'coinRedeemed',
    'coinDiscountPaise',
    'roundOffPaise',
    'totalPaise',
    'status',
    'approvedBy',
    'publicToken',
    'exchangeOf',
    'needsReview',
    'createdBy',
    'createdAt',
    'updatedAt',
  ],
  bill_items: [
    'id',
    'billId',
    'businessId',
    'variantId',
    'nameSnapshot',
    'barcodeSnapshot',
    'attributesSnapshot',
    'qty',
    'mrpPaise',
    'unitPricePaise',
    'discountPaise',
    'lineTotalPaise',
    'costSnapshotPaise',
    'createdAt',
    'updatedAt',
  ],
  payments: [
    'id',
    'billId',
    'businessId',
    'method',
    'amountPaise',
    'reference',
    'createdAt',
    'updatedAt',
  ],
  stock_movements: [
    'id',
    'businessId',
    'variantId',
    'qtyDelta',
    'reason',
    'refId',
    'note',
    'createdBy',
    'deviceId',
    'createdAt',
    'updatedAt',
  ],
  coin_ledger: [
    'id',
    'orgId',
    'customerId',
    'businessId',
    'billId',
    'type',
    'coins',
    'note',
    'createdBy',
    'createdAt',
    'updatedAt',
  ],
  credit_ledger: [
    'id',
    'orgId',
    'customerId',
    'businessId',
    'type',
    'amountPaise',
    'billId',
    'note',
    'createdBy',
    'createdAt',
    'updatedAt',
  ],
  returns: [
    'id',
    'businessId',
    'originalBillId',
    'refundMethod',
    'refundPaise',
    'reason',
    'approvedBy',
    'exchangeBillId',
    'createdBy',
    'createdAt',
    'updatedAt',
  ],
  return_items: [
    'id',
    'returnId',
    'businessId',
    'billItemId',
    'variantId',
    'qty',
    'refundPaise',
    'restock',
    'damaged',
    'createdAt',
    'updatedAt',
  ],
  audit_log: [
    'id',
    'orgId',
    'businessId',
    'actor',
    'action',
    'entity',
    'entityId',
    'meta',
    'createdAt',
    'updatedAt',
  ],
};

const FIELD_TO_COLUMN_OVERRIDES: Partial<Record<SyncedTableName, Record<string, string>>> = {
  products: {
    imageDataUrl: 'image_path',
  },
  stock_movements: {
    kind: 'reason',
  },
};

const COLUMN_TO_FIELD_OVERRIDES: Partial<Record<SyncedTableName, Record<string, string>>> = {
  products: {
    image_path: 'imageDataUrl',
  },
};

export function camelToSnake(key: string): string {
  return key.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
}

export function snakeToCamel(key: string): string {
  return key.replace(/_([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

export function mapClientFieldToServerColumn(table: SyncedTableName, field: string): string {
  const override = FIELD_TO_COLUMN_OVERRIDES[table]?.[field];
  if (override) return override;
  return camelToSnake(field);
}

/**
 * Central mapper: converts a Dexie/outbox row (camelCase or legacy snake_case)
 * into a clean server row containing ONLY columns present in SERVER_TABLE_COLUMNS[table].
 */
export function toServerRow(
  table: SyncedTableName,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const allowedCols = new Set(SERVER_TABLE_COLUMNS[table]);
  const localOnly = new Set(LOCAL_ONLY_FIELDS[table]);
  const out: Record<string, unknown> = {};

  for (const [rawKey, rawVal] of Object.entries(row)) {
    if (localOnly.has(rawKey)) continue;
    if (rawKey === 'sync_seq' || rawKey === 'syncSeq') continue;
    const col = allowedCols.has(rawKey) ? rawKey : mapClientFieldToServerColumn(table, rawKey);
    if (!allowedCols.has(col)) continue;
    if (rawVal === undefined) continue;
    // Prefer canonical key over legacy alias if both exist
    if (col in out && rawKey === 'kind') continue;
    out[col] = rawVal;
  }

  if (table === 'stock_movements') {
    const rawReason = out.reason ?? row.reason ?? row.kind;
    out.reason = normalizeStockReason(rawReason).reason;
  }

  if (table === 'variants') {
    const sku = String(out.sku ?? '').trim();
    if (!sku) {
      out.sku = String(out.barcode ?? out.id ?? '');
    }
  }

  return out;
}

/**
 * Converts a snake_case server row from sync_pull into a camelCase Dexie row.
 */
export function fromServerRow(
  table: SyncedTableName,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const overrides = COLUMN_TO_FIELD_OVERRIDES[table] ?? {};
  const out: Record<string, unknown> = {};
  for (const [col, val] of Object.entries(row)) {
    if (col === 'sync_seq') continue;
    const field = overrides[col] ?? snakeToCamel(col);
    out[field] = val;
  }
  return out;
}

export function isSyncedTableName(value: string): value is SyncedTableName {
  return (SYNCED_TABLES as readonly string[]).includes(value);
}
