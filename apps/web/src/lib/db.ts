import Dexie, { type Table } from 'dexie';
import {
  normalizeBarcode,
  normalizeStockReason,
  type BusinessType,
  type CoinRules,
  type PermissionSet,
  type RoleName,
  type StockMovementReason,
  type SupportedLanguage,
} from '@tillivo/shared';

export interface LocalPreference {
  key: string;
  value: string;
  updatedAt: string;
}

export interface LocalOrganization {
  id: string;
  name: string;
  coinRules: CoinRules;
  createdAt: string;
  updatedAt: string;
}

export interface LocalBusiness {
  id: string;
  orgId: string;
  name: string;
  type: BusinessType;
  code: string;
  address: string;
  phone: string;
  gstin: string | null;
  upiId: string | null;
  receiptFooter: string;
  printerPaper: 58 | 80;
  allowNegativeStock: boolean;
  roundOffEnabled: boolean;
  requirePinForRedeem: boolean;
  redeemVerification?: 'off' | 'manager_pin' | 'whatsapp_otp';
  verifyCustomerPhone?: boolean;
  coinOverride: Partial<CoinRules> | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalCategory {
  id: string;
  businessId: string;
  name: string;
  sortOrder?: number;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalAuthAccount {
  id: string;
  orgId: string;
  businessId: string | null;
  shopCode: string;
  username: string;
  displayName: string;
  role: RoleName;
  permissions: Partial<PermissionSet>;
  maxDiscountPercent: number;
  active: boolean;
  salt: string;
  secretHash: string;
  failedAttempts: number;
  lockedUntil: string | null;
  language: SupportedLanguage;
  createdAt: string;
  updatedAt: string;
}

export interface LocalSession {
  key: 'current';
  userId: string;
  orgId: string;
  activeBusinessId: string;
  displayName: string;
  username: string;
  role: RoleName;
  permissions: Partial<PermissionSet>;
  maxDiscountPercent: number;
  onboardingCompleted: boolean;
  expiresAt: string;
  updatedAt: string;
}

export interface LocalDevice {
  id: string;
  businessId: string;
  name: string;
  code: string;
  lastSequence: number;
  createdAt: string;
  updatedAt: string;
}

export interface LocalProduct {
  id: string;
  businessId: string;
  categoryId: string | null;
  name: string;
  brand: string;
  modelNo?: string;
  description?: string;
  imageDataUrl: string | null;
  imageId?: string | null;
  quickSell: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LocalProductImage {
  id: string;
  orgId: string;
  businessId: string;
  productId: string | null;
  variantId: string | null;
  path: string;
  thumbPath: string;
  bytes: number;
  width: number;
  height: number;
  mime: 'image/webp' | 'image/jpeg';
  sha256: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  status: 'pending' | 'ready' | 'orphaned' | 'rejected';
}

export interface LocalBusinessVocab {
  id: string;
  orgId: string;
  businessId: string;
  kind: 'brand' | 'model' | 'category' | 'color';
  value: string;
  usesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface LocalImageBlob {
  id: string;
  orgId: string;
  businessId: string;
  productId: string | null;
  mainBlob: Blob | null;
  thumbBlob: Blob;
  status: 'local' | 'uploading' | 'uploaded' | 'failed';
  attempts: number;
  lastError: string | null;
  createdAt: string;
}

export interface LocalVariant {
  id: string;
  productId: string;
  businessId: string;
  sku: string;
  barcode: string;
  barcodeNorm?: string | null;
  attributes: { size?: string; color?: string };
  mrpPaise: number;
  pricePaise: number;
  minPricePaise: number;
  costPaise?: number; // omitted when cached for cashier
  reorderLevel: number;
  imageId?: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type { StockMovementReason };

export interface LocalStockMovement {
  id: string;
  businessId: string;
  variantId: string;
  qtyDelta: number;
  reason: StockMovementReason;
  refId: string | null;
  note: string;
  createdBy: string;
  deviceId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalCustomer {
  id: string;
  orgId: string;
  phone: string;
  name: string;
  whatsappOk: boolean;
  consentAt: string | null;
  verifiedAt?: string | null;
  notes: string;
  anonymizedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalBill {
  id: string;
  businessId: string;
  billNo: string;
  deviceId: string | null;
  customerId: string | null;
  subtotalPaise: number;
  itemDiscountPaise: number;
  billDiscountPaise: number;
  coinRedeemed: number;
  coinDiscountPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  status: 'completed' | 'void';
  approvedBy: string | null;
  publicToken: string;
  exchangeOf?: string | null;
  needsReview?: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalBillItem {
  id: string;
  billId: string;
  businessId: string;
  variantId: string;
  nameSnapshot: string;
  barcodeSnapshot: string;
  attributesSnapshot: { size?: string; color?: string };
  qty: number;
  mrpPaise: number;
  unitPricePaise: number;
  discountPaise: number;
  lineTotalPaise: number;
  costSnapshotPaise?: number;
  createdAt: string;
  updatedAt: string;
}

export interface LocalPayment {
  id: string;
  billId: string;
  businessId: string;
  method: 'cash' | 'upi' | 'credit';
  amountPaise: number;
  reference: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalCoinLedger {
  id: string;
  orgId: string;
  customerId: string;
  businessId: string;
  billId: string | null;
  type: 'earn' | 'redeem' | 'reverse' | 'adjust' | 'expire';
  coins: number;
  note: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalCreditLedger {
  id: string;
  orgId: string;
  customerId: string;
  businessId: string;
  type: 'charge' | 'payment';
  amountPaise: number;
  billId: string | null;
  note: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalReturn {
  id: string;
  businessId: string;
  originalBillId: string;
  refundMethod: 'cash' | 'upi' | 'coins' | 'credit';
  refundPaise: number;
  reason: string;
  approvedBy: string | null;
  exchangeBillId?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalReturnItem {
  id: string;
  returnId: string;
  businessId: string;
  billItemId: string;
  variantId: string;
  qty: number;
  refundPaise: number;
  restock: boolean;
  damaged: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LocalAuditLog {
  id: string;
  orgId: string;
  businessId: string | null;
  actor: string;
  action: string;
  entity: string;
  entityId: string | null;
  meta: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface LocalHeldBill {
  id: string;
  businessId: string;
  label: string;
  customerId: string | null;
  items: Array<{ variantId: string; qty: number; discountPaise: number }>;
  billDiscountPaise: number;
  createdAt: string;
}

export type SyncTableName =
  | 'businesses'
  | 'categories'
  | 'devices'
  | 'product_images'
  | 'business_vocab'
  | 'products'
  | 'variants'
  | 'stock_movements'
  | 'customers'
  | 'bills'
  | 'bill_items'
  | 'payments'
  | 'coin_ledger'
  | 'credit_ledger'
  | 'returns'
  | 'return_items'
  | 'audit_log';

export interface OutboxEntry {
  id: string;
  table: SyncTableName;
  op: 'upsert' | 'insert';
  rowId: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'done' | 'failed';
  attempts: number;
  nextRetryAt: string;
  lastError: string | null;
  createdAt: string;
}

export interface SyncStateEntry {
  table: SyncTableName;
  lastPulledAt: string;
  lastSeq?: number;
}

export interface QuarantineEntry {
  id: string;
  table: SyncTableName;
  rowId: string;
  reason: string;
  errorCode?: string;
  appVersion?: string;
  blockedByParent?: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface SyncMetaEntry {
  key: string;
  value: string;
  updatedAt: string;
}

export class TillivoMetaDB extends Dexie {
  preferences!: Table<LocalPreference, string>;
  authAccounts!: Table<LocalAuthAccount, string>;
  sessions!: Table<LocalSession, string>;

  constructor(name = 'tillivo_meta') {
    super(name);
    this.version(1).stores({
      preferences: 'key, updatedAt',
      authAccounts: 'id, orgId, [shopCode+username], username',
      sessions: 'key',
    });
  }
}

export class TillivoDB extends Dexie {
  preferences!: Table<LocalPreference, string>;
  organizations!: Table<LocalOrganization, string>;
  businesses!: Table<LocalBusiness, string>;
  categories!: Table<LocalCategory, string>;
  authAccounts!: Table<LocalAuthAccount, string>;
  sessions!: Table<LocalSession, string>;
  devices!: Table<LocalDevice, string>;
  productImages!: Table<LocalProductImage, string>;
  localImages!: Table<LocalImageBlob, string>;
  businessVocab!: Table<LocalBusinessVocab, string>;
  products!: Table<LocalProduct, string>;
  variants!: Table<LocalVariant, string>;
  stockMovements!: Table<LocalStockMovement, string>;
  customers!: Table<LocalCustomer, string>;
  bills!: Table<LocalBill, string>;
  billItems!: Table<LocalBillItem, string>;
  payments!: Table<LocalPayment, string>;
  coinLedger!: Table<LocalCoinLedger, string>;
  creditLedger!: Table<LocalCreditLedger, string>;
  returns!: Table<LocalReturn, string>;
  returnItems!: Table<LocalReturnItem, string>;
  auditLog!: Table<LocalAuditLog, string>;
  heldBills!: Table<LocalHeldBill, string>;
  outbox!: Table<OutboxEntry, string>;
  syncState!: Table<SyncStateEntry, SyncTableName>;
  quarantine!: Table<QuarantineEntry, string>;
  syncMeta!: Table<SyncMetaEntry, string>;

  constructor(name = 'tillivo_org_default') {
    super(name);
    this.version(1).stores({
      preferences: 'key, updatedAt',
    });
    this.version(2).stores({
      preferences: 'key, updatedAt',
      organizations: 'id, updatedAt',
      businesses: 'id, orgId, code, updatedAt',
      categories: 'id, businessId, name',
      authAccounts: 'id, orgId, [shopCode+username], username',
      sessions: 'key',
    });
    this.version(3).stores({
      preferences: 'key, updatedAt',
      organizations: 'id, updatedAt',
      businesses: 'id, orgId, code, updatedAt',
      categories: 'id, businessId, name, updatedAt',
      authAccounts: 'id, orgId, [shopCode+username], username',
      sessions: 'key',
      devices: 'id, businessId, code, updatedAt',
      products: 'id, businessId, categoryId, name, updatedAt',
      variants: 'id, productId, businessId, [businessId+barcode], barcode, sku, updatedAt',
      stockMovements: 'id, businessId, variantId, createdAt, updatedAt',
      customers: 'id, orgId, [orgId+phone], phone, updatedAt',
      bills: 'id, businessId, billNo, customerId, publicToken, createdAt, updatedAt',
      billItems: 'id, billId, businessId, variantId, updatedAt',
      payments: 'id, billId, businessId, method, updatedAt',
      coinLedger: 'id, orgId, customerId, businessId, billId, createdAt, updatedAt',
      creditLedger: 'id, orgId, customerId, businessId, billId, createdAt, updatedAt',
      returns: 'id, businessId, originalBillId, createdAt, updatedAt',
      returnItems: 'id, returnId, businessId, billItemId, updatedAt',
      auditLog: 'id, orgId, businessId, createdAt, updatedAt',
      heldBills: 'id, businessId, createdAt',
      outbox: 'id, status, table, createdAt, nextRetryAt',
      syncState: 'table',
    });
    this.version(4).stores({
      preferences: 'key, updatedAt',
      organizations: 'id, updatedAt',
      businesses: 'id, orgId, code, updatedAt',
      categories: 'id, businessId, name, updatedAt',
      authAccounts: 'id, orgId, [shopCode+username], username',
      sessions: 'key',
      devices: 'id, businessId, code, updatedAt',
      products: 'id, businessId, categoryId, name, updatedAt',
      variants: 'id, productId, businessId, [businessId+barcode], barcode, sku, updatedAt',
      stockMovements: 'id, businessId, variantId, createdAt, updatedAt',
      customers: 'id, orgId, [orgId+phone], phone, updatedAt',
      bills: 'id, businessId, billNo, customerId, publicToken, createdAt, updatedAt',
      billItems: 'id, billId, businessId, variantId, updatedAt',
      payments: 'id, billId, businessId, method, updatedAt',
      coinLedger: 'id, orgId, customerId, businessId, billId, createdAt, updatedAt',
      creditLedger: 'id, orgId, customerId, businessId, billId, createdAt, updatedAt',
      returns: 'id, businessId, originalBillId, createdAt, updatedAt',
      returnItems: 'id, returnId, businessId, billItemId, updatedAt',
      auditLog: 'id, orgId, businessId, createdAt, updatedAt',
      heldBills: 'id, businessId, createdAt',
      outbox: 'id, status, table, createdAt, nextRetryAt',
      syncState: 'table',
      quarantine: 'id, table, rowId, createdAt',
      syncMeta: 'key, updatedAt',
    });
    this.version(5)
      .stores({
        preferences: 'key, updatedAt',
        organizations: 'id, updatedAt',
        businesses: 'id, orgId, code, updatedAt',
        categories: 'id, businessId, name, updatedAt',
        authAccounts: 'id, orgId, [shopCode+username], username',
        sessions: 'key',
        devices: 'id, businessId, code, updatedAt',
        products: 'id, businessId, categoryId, name, updatedAt',
        variants: 'id, productId, businessId, [businessId+barcode], barcode, sku, updatedAt',
        stockMovements: 'id, businessId, variantId, createdAt, updatedAt',
        customers: 'id, orgId, [orgId+phone], phone, updatedAt',
        bills: 'id, businessId, billNo, customerId, publicToken, createdAt, updatedAt',
        billItems: 'id, billId, businessId, variantId, updatedAt',
        payments: 'id, billId, businessId, method, updatedAt',
        coinLedger: 'id, orgId, customerId, businessId, billId, createdAt, updatedAt',
        creditLedger: 'id, orgId, customerId, businessId, billId, createdAt, updatedAt',
        returns: 'id, businessId, originalBillId, createdAt, updatedAt',
        returnItems: 'id, returnId, businessId, billItemId, updatedAt',
        auditLog: 'id, orgId, businessId, createdAt, updatedAt',
        heldBills: 'id, businessId, createdAt',
        outbox: 'id, status, table, createdAt, nextRetryAt',
        syncState: 'table',
        quarantine: 'id, table, rowId, createdAt',
        syncMeta: 'key, updatedAt',
      })
      .upgrade(async (tx) => {
        const unmappedValues = new Set<string>();
        const migratePayload = (payload: Record<string, unknown>) => {
          if (!('kind' in payload) && 'reason' in payload) return payload;
          const { reason, unmapped } = normalizeStockReason(payload.reason ?? payload.kind);
          if (unmapped) unmappedValues.add(unmapped);
          const next: Record<string, unknown> = { ...payload, reason };
          delete next.kind;
          return next;
        };

        await tx
          .table('stockMovements')
          .toCollection()
          .modify((mov: Record<string, unknown>) => {
            if ('kind' in mov) {
              const { reason, unmapped } = normalizeStockReason(mov.reason ?? mov.kind);
              if (unmapped) unmappedValues.add(unmapped);
              mov.reason = reason;
              delete mov.kind;
            }
          });

        await tx
          .table('outbox')
          .toCollection()
          .modify((entry: OutboxEntry) => {
            if (entry.table === 'stock_movements' && entry.payload) {
              entry.payload = migratePayload(entry.payload);
            }
          });

        await tx
          .table('quarantine')
          .toCollection()
          .modify((entry: QuarantineEntry) => {
            if (entry.table === 'stock_movements' && entry.payload) {
              entry.payload = migratePayload(entry.payload);
            }
          });

        if (unmappedValues.size > 0) {
          await tx.table('syncMeta').put({
            key: 'unmapped_stock_reasons',
            value: JSON.stringify([...unmappedValues]),
            updatedAt: new Date().toISOString(),
          });
        }
      });
    this.version(6).stores({
      preferences: 'key, updatedAt',
      organizations: 'id, updatedAt',
      businesses: 'id, orgId, code, updatedAt',
      categories: 'id, businessId, name, updatedAt',
      authAccounts: 'id, orgId, [shopCode+username], username',
      sessions: 'key',
      devices: 'id, businessId, code, updatedAt',
      productImages: 'id, businessId, [businessId+sha256], productId, variantId, status, updatedAt',
      localImages: 'id, orgId, businessId, productId, status, createdAt',
      products: 'id, businessId, categoryId, name, imageId, updatedAt',
      variants: 'id, productId, businessId, [businessId+barcode], barcode, sku, imageId, updatedAt',
      stockMovements: 'id, businessId, variantId, createdAt, updatedAt',
      customers: 'id, orgId, [orgId+phone], phone, updatedAt',
      bills: 'id, businessId, billNo, customerId, publicToken, createdAt, updatedAt',
      billItems: 'id, billId, businessId, variantId, updatedAt',
      payments: 'id, billId, businessId, method, updatedAt',
      coinLedger: 'id, orgId, customerId, businessId, billId, createdAt, updatedAt',
      creditLedger: 'id, orgId, customerId, businessId, billId, createdAt, updatedAt',
      returns: 'id, businessId, originalBillId, createdAt, updatedAt',
      returnItems: 'id, returnId, businessId, billItemId, updatedAt',
      auditLog: 'id, orgId, businessId, createdAt, updatedAt',
      heldBills: 'id, businessId, createdAt',
      outbox: 'id, status, table, createdAt, nextRetryAt',
      syncState: 'table',
      quarantine: 'id, table, rowId, createdAt',
      syncMeta: 'key, updatedAt',
    });
    this.version(7).stores({
      preferences: 'key, updatedAt',
      organizations: 'id, updatedAt',
      businesses: 'id, orgId, code, updatedAt',
      categories: 'id, businessId, name, updatedAt',
      authAccounts: 'id, orgId, [shopCode+username], username',
      sessions: 'key',
      devices: 'id, businessId, code, updatedAt',
      productImages: 'id, businessId, [businessId+sha256], productId, variantId, status, updatedAt',
      localImages: 'id, orgId, businessId, productId, status, createdAt',
      businessVocab: 'id, orgId, businessId, [businessId+kind], usesCount, updatedAt',
      products: 'id, businessId, categoryId, name, imageId, updatedAt',
      variants: 'id, productId, businessId, [businessId+barcode], barcode, sku, imageId, updatedAt',
      stockMovements: 'id, businessId, variantId, createdAt, updatedAt',
      customers: 'id, orgId, [orgId+phone], phone, updatedAt',
      bills: 'id, businessId, billNo, customerId, publicToken, createdAt, updatedAt',
      billItems: 'id, billId, businessId, variantId, updatedAt',
      payments: 'id, billId, businessId, method, updatedAt',
      coinLedger: 'id, orgId, customerId, businessId, billId, createdAt, updatedAt',
      creditLedger: 'id, orgId, customerId, businessId, billId, createdAt, updatedAt',
      returns: 'id, businessId, originalBillId, createdAt, updatedAt',
      returnItems: 'id, returnId, businessId, billItemId, updatedAt',
      auditLog: 'id, orgId, businessId, createdAt, updatedAt',
      heldBills: 'id, businessId, createdAt',
      outbox: 'id, status, table, createdAt, nextRetryAt',
      syncState: 'table',
      quarantine: 'id, table, rowId, createdAt',
      syncMeta: 'key, updatedAt',
    });
    this.version(8)
      .stores({
        preferences: 'key, updatedAt',
        organizations: 'id, updatedAt',
        businesses: 'id, orgId, code, updatedAt',
        categories: 'id, businessId, name, updatedAt',
        authAccounts: 'id, orgId, [shopCode+username], username',
        sessions: 'key',
        devices: 'id, businessId, code, updatedAt',
        productImages:
          'id, businessId, [businessId+sha256], productId, variantId, status, updatedAt',
        localImages: 'id, orgId, businessId, productId, status, createdAt',
        businessVocab: 'id, orgId, businessId, [businessId+kind], usesCount, updatedAt',
        products: 'id, businessId, categoryId, name, imageId, updatedAt',
        variants:
          'id, productId, businessId, [businessId+barcode], [businessId+barcodeNorm], barcode, barcodeNorm, sku, imageId, updatedAt',
        stockMovements: 'id, businessId, variantId, createdAt, updatedAt',
        customers: 'id, orgId, [orgId+phone], phone, updatedAt',
        bills: 'id, businessId, billNo, customerId, publicToken, createdAt, updatedAt',
        billItems: 'id, billId, businessId, variantId, updatedAt',
        payments: 'id, billId, businessId, method, updatedAt',
        coinLedger: 'id, orgId, customerId, businessId, billId, createdAt, updatedAt',
        creditLedger: 'id, orgId, customerId, businessId, billId, createdAt, updatedAt',
        returns: 'id, businessId, originalBillId, createdAt, updatedAt',
        returnItems: 'id, returnId, businessId, billItemId, updatedAt',
        auditLog: 'id, orgId, businessId, createdAt, updatedAt',
        heldBills: 'id, businessId, createdAt',
        outbox: 'id, status, table, createdAt, nextRetryAt',
        syncState: 'table',
        quarantine: 'id, table, rowId, createdAt',
        syncMeta: 'key, updatedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('variants')
          .toCollection()
          .modify((v: { barcode?: string; barcodeNorm?: string | null }) => {
            if (!v.barcodeNorm && v.barcode) {
              v.barcodeNorm = normalizeBarcode(v.barcode) || null;
            }
          });
      });
  }
}

export function getOrgDbName(orgId: string): string {
  return `tillivo_org_${orgId}`;
}

export const metaDb = new TillivoMetaDB();
const orgDbCache = new Map<string, TillivoDB>();
let activeOrgId = 'default';

export function getOrgDb(orgId: string): TillivoDB {
  const key = orgId || 'default';
  let instance = orgDbCache.get(key);
  if (!instance) {
    instance = new TillivoDB(getOrgDbName(key));
    orgDbCache.set(key, instance);
  }
  return instance;
}

export function getActiveOrgId(): string {
  return activeOrgId;
}

export function setActiveOrgDb(orgId: string | null): TillivoDB {
  activeOrgId = orgId || 'default';
  return getOrgDb(activeOrgId);
}

export async function deleteOrgDb(orgId: string): Promise<void> {
  const instance = orgDbCache.get(orgId);
  if (instance) {
    instance.close();
    orgDbCache.delete(orgId);
  }
  await Dexie.delete(getOrgDbName(orgId));
}

export const db: TillivoDB = new Proxy({} as TillivoDB, {
  get(_target, prop) {
    const active = getOrgDb(activeOrgId);
    const val = Reflect.get(active, prop, active);
    return typeof val === 'function' ? val.bind(active) : val;
  },
});
