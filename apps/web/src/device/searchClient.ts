import {
  ProductSearchEngine,
  type SearchFilters,
  type SearchableVariantDoc,
} from '@tillivo/shared';
import { db } from '../lib/db';
import type { SearchWorkerRequest, SearchWorkerResponse } from './searchWorker';

let worker: Worker | null = null;
let fallbackEngine: ProductSearchEngine | null = null;
let reqId = 0;
const pending = new Map<
  number,
  { resolve: (res: SearchWorkerResponse) => void; reject: (err: Error) => void }
>();

let indexedBusinessId: string | null = null;
let indexedCanViewCost = false;
let buildPromise: Promise<void> | null = null;
let hooksBound = false;
let refreshTimer: number | null = null;

function getFallbackEngine(): ProductSearchEngine {
  if (!fallbackEngine) fallbackEngine = new ProductSearchEngine();
  return fallbackEngine;
}

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!worker) {
    worker = new Worker(new URL('./searchWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<SearchWorkerResponse>) => {
      const entry = pending.get(event.data.id);
      if (!entry) return;
      pending.delete(event.data.id);
      entry.resolve(event.data);
    };
    worker.onerror = () => {
      for (const entry of pending.values()) {
        entry.reject(new Error('Search worker failed'));
      }
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

async function callWorker(req: SearchWorkerRequest): Promise<SearchWorkerResponse> {
  const w = getWorker();
  if (!w) {
    const eng = getFallbackEngine();
    switch (req.type) {
      case 'replaceAll':
        eng.replaceAll(req.docs);
        return { id: req.id, ok: true, count: eng.size() };
      case 'upsert':
        eng.upsert(req.doc);
        return { id: req.id, ok: true, count: eng.size() };
      case 'remove':
        eng.remove(req.variantId);
        return { id: req.id, ok: true, count: eng.size() };
      case 'search':
        return { id: req.id, ok: true, results: eng.search(req.query, req.filters) };
      case 'quickPicks':
        return { id: req.id, ok: true, results: eng.getQuickPicks(req.filters) };
    }
  }

  return new Promise<SearchWorkerResponse>((resolve, reject) => {
    pending.set(req.id, { resolve, reject });
    w.postMessage(req);
  });
}

function scheduleIndexRebuild(): void {
  if (!indexedBusinessId || typeof window === 'undefined') return;
  if (refreshTimer !== null) window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => {
    refreshTimer = null;
    if (indexedBusinessId) {
      buildPromise = rebuildIndex(indexedBusinessId, indexedCanViewCost);
    }
  }, 150);
}

function bindDexieHooks(): void {
  if (hooksBound) return;
  hooksBound = true;
  db.products.hook('creating', () => scheduleIndexRebuild());
  db.products.hook('updating', () => scheduleIndexRebuild());
  db.products.hook('deleting', () => scheduleIndexRebuild());
  db.variants.hook('creating', () => scheduleIndexRebuild());
  db.variants.hook('updating', () => scheduleIndexRebuild());
  db.variants.hook('deleting', () => scheduleIndexRebuild());
  db.stockMovements.hook('creating', () => scheduleIndexRebuild());
  db.categories.hook('updating', () => scheduleIndexRebuild());
}

async function rebuildIndex(businessId: string, canViewCost: boolean): Promise<void> {
  const [products, variants, categories, movements, billItems] = await Promise.all([
    db.products.where('businessId').equals(businessId).toArray(),
    db.variants.where('businessId').equals(businessId).toArray(),
    db.categories.where('businessId').equals(businessId).toArray(),
    db.stockMovements.where('businessId').equals(businessId).toArray(),
    db.billItems.where('businessId').equals(businessId).toArray(),
  ]);

  const prodMap = new Map(products.map((p) => [p.id, p]));
  const catMap = new Map(categories.filter((c) => !c.deletedAt).map((c) => [c.id, c.name]));

  const onHandMap = new Map<string, number>();
  for (const m of movements) {
    onHandMap.set(m.variantId, (onHandMap.get(m.variantId) ?? 0) + m.qtyDelta);
  }

  const salesMap = new Map<string, number>();
  for (const bi of billItems) {
    salesMap.set(bi.variantId, (salesMap.get(bi.variantId) ?? 0) + bi.qty);
  }

  const docs: SearchableVariantDoc[] = [];
  for (const v of variants) {
    const p = prodMap.get(v.productId);
    if (!p || !p.active || !v.active) continue;
    const extraParts: string[] = [];
    for (const [k, val] of Object.entries(v.attributes ?? {})) {
      if (typeof val === 'string' && val && k !== 'size' && k !== 'color') {
        extraParts.push(val);
      }
    }
    docs.push({
      id: v.id,
      productId: p.id,
      businessId,
      productName: p.name,
      brand: p.brand,
      modelNo: (p as { modelNo?: string }).modelNo,
      description: (p as { description?: string }).description,
      categoryId: p.categoryId,
      categoryName: p.categoryId ? (catMap.get(p.categoryId) ?? '') : '',
      sku: v.sku,
      barcode: v.barcode,
      barcodeNorm: v.barcodeNorm ?? null,
      size: v.attributes.size,
      color: v.attributes.color,
      extraAttributes: extraParts.join(' '),
      pricePaise: v.pricePaise,
      mrpPaise: v.mrpPaise,
      minPricePaise: v.minPricePaise,
      costPaise: canViewCost ? v.costPaise : undefined,
      imageId: v.imageId ?? p.imageId ?? null,
      imageDataUrl: p.imageDataUrl,
      onHand: onHandMap.get(v.id) ?? 0,
      active: true,
      quickSell: p.quickSell,
      salesCount: salesMap.get(v.id) ?? 0,
    });
  }

  bindDexieHooks();
  await callWorker({ id: ++reqId, type: 'replaceAll', docs });
}

export async function ensureSearchIndex(businessId: string, canViewCost: boolean): Promise<void> {
  if (indexedBusinessId !== businessId || indexedCanViewCost !== canViewCost || !buildPromise) {
    indexedBusinessId = businessId;
    indexedCanViewCost = canViewCost;
    buildPromise = rebuildIndex(businessId, canViewCost);
  }
  await buildPromise;
}

export async function invalidateSearchIndex(): Promise<void> {
  if (indexedBusinessId) {
    buildPromise = rebuildIndex(indexedBusinessId, indexedCanViewCost);
    await buildPromise;
  }
}

export async function searchCatalog(
  businessId: string,
  query: string,
  filters: SearchFilters,
  canViewCost: boolean,
): Promise<SearchableVariantDoc[]> {
  await ensureSearchIndex(businessId, canViewCost);
  const res = await callWorker({
    id: ++reqId,
    type: query.trim() ? 'search' : 'quickPicks',
    query,
    filters,
  });
  return res.ok ? (res.results ?? []) : [];
}

