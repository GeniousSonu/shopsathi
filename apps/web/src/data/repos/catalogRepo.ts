import { barcodeCandidates, generateUuidV7, normalizeBarcode } from '@tillivo/shared';
import {
  db,
  type LocalAuditLog,
  type LocalCategory,
  type LocalProduct,
  type LocalStockMovement,
  type LocalVariant,
} from '../../lib/db';
import { enqueueOutbox } from '../sync/syncEngine';
import { categoryRepo } from './categoryRepo';

export interface VariantWithProduct {
  variant: LocalVariant;
  product: LocalProduct;
  categoryName: string;
  onHand: number;
}

export interface SaveProductVariantInput {
  businessId: string;
  userId: string;
  productId?: string;
  variantId?: string;
  categoryId: string | null;
  name: string;
  brand: string;
  imageDataUrl: string | null;
  imageId?: string | null;
  variantImageId?: string | null;
  quickSell: boolean;
  sku: string;
  barcode: string;
  size: string;
  color: string;
  mrpPaise: number;
  pricePaise: number;
  minPricePaise: number;
  costPaise: number;
  reorderLevel: number;
  openingStock: number;
}

export function generateInternalBarcode(prefix = 'SS'): string {
  const rand = Math.floor(100000000 + Math.random() * 900000000);
  return `${prefix}${rand}`;
}

/**
 * The active item holding this barcode in a shop. Deleted (inactive) items keep their
 * barcode only as history and never block it (server: partial unique index on active).
 */
async function findActiveBarcodeOwner(
  businessId: string,
  barcode: string,
  barcodeNorm: string | null,
): Promise<LocalVariant | undefined> {
  return (
    (barcodeNorm
      ? await db.variants
          .where('[businessId+barcodeNorm]')
          .equals([businessId, barcodeNorm])
          .filter((v) => v.active)
          .first()
      : undefined) ??
    (await db.variants
      .where('[businessId+barcode]')
      .equals([businessId, barcode])
      .filter((v) => v.active)
      .first())
  );
}

export const catalogRepo = {
  async listCategories(businessId: string): Promise<LocalCategory[]> {
    return categoryRepo.listCategories(businessId);
  },

  async createCategory(businessId: string, name: string): Promise<LocalCategory> {
    return categoryRepo.createCategory(businessId, name);
  },

  async findVariantByBarcode(
    businessId: string,
    barcode: string,
    canViewCost: boolean,
  ): Promise<VariantWithProduct | null> {
    const candidates = barcodeCandidates(barcode);
    if (candidates.length === 0) return null;

    // A reused barcode also sits on the deleted item it came from: always pick the active one.
    let variant: LocalVariant | undefined;
    for (const candidate of candidates) {
      variant = await findActiveBarcodeOwner(businessId, candidate, candidate);
      if (variant) break;
    }
    if (!variant || !variant.active) return null;
    const product = await db.products.get(variant.productId);
    if (!product || !product.active) return null;

    const movements = await db.stockMovements.where('variantId').equals(variant.id).toArray();
    const onHand = movements.reduce((sum, m) => sum + m.qtyDelta, 0);
    const cat = product.categoryId ? await db.categories.get(product.categoryId) : null;

    const safeVariant: LocalVariant = canViewCost ? variant : { ...variant, costPaise: undefined };

    return {
      variant: safeVariant,
      product,
      categoryName: cat?.name ?? '',
      onHand,
    };
  },

  async listVariantsWithProducts(
    businessId: string,
    canViewCost: boolean,
    searchQuery = '',
    categoryId = '',
  ): Promise<VariantWithProduct[]> {
    const [products, variants, categories, movements] = await Promise.all([
      db.products
        .where('businessId')
        .equals(businessId)
        .filter((p) => p.active)
        .toArray(),
      db.variants
        .where('businessId')
        .equals(businessId)
        .filter((v) => v.active)
        .toArray(),
      db.categories.where('businessId').equals(businessId).toArray(),
      db.stockMovements.where('businessId').equals(businessId).toArray(),
    ]);

    const productMap = new Map(products.map((p) => [p.id, p]));
    const catMap = new Map(categories.map((c) => [c.id, c.name]));
    const stockMap = new Map<string, number>();
    for (const m of movements) {
      stockMap.set(m.variantId, (stockMap.get(m.variantId) ?? 0) + m.qtyDelta);
    }

    const q = searchQuery.trim().toLowerCase();
    const results: VariantWithProduct[] = [];

    for (const v of variants) {
      const product = productMap.get(v.productId);
      if (!product) continue;
      if (categoryId && product.categoryId !== categoryId) continue;

      if (q) {
        const hay = [
          product.name,
          product.brand,
          v.barcode,
          v.sku,
          v.attributes.size ?? '',
          v.attributes.color ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) continue;
      }

      const safeVariant: LocalVariant = canViewCost ? v : { ...v, costPaise: undefined };
      results.push({
        variant: safeVariant,
        product,
        categoryName: product.categoryId ? (catMap.get(product.categoryId) ?? '') : '',
        onHand: stockMap.get(v.id) ?? 0,
      });
    }

    return results.sort((a, b) => a.product.name.localeCompare(b.product.name));
  },

  async saveProductAndVariant(input: SaveProductVariantInput): Promise<{
    product: LocalProduct;
    variant: LocalVariant;
  }> {
    const barcode = input.barcode.trim() || generateInternalBarcode();
    const barcodeNorm = normalizeBarcode(barcode) || null;
    const sku = input.sku.trim() || barcode;

    // Duplicate barcode protection per (businessId, barcodeNorm); deleted items don't count
    const duplicate = await findActiveBarcodeOwner(input.businessId, barcode, barcodeNorm);

    if (duplicate && duplicate.id !== input.variantId) {
      throw new Error('items.errors.duplicateBarcode');
    }

    const now = new Date().toISOString();
    const productId = input.productId ?? generateUuidV7();
    const variantId = input.variantId ?? generateUuidV7();

    const product: LocalProduct = {
      id: productId,
      businessId: input.businessId,
      categoryId: input.categoryId,
      name: input.name.trim(),
      brand: input.brand.trim(),
      imageDataUrl: input.imageDataUrl,
      imageId: input.imageId ?? null,
      quickSell: input.quickSell,
      active: true,
      createdAt: now,
      updatedAt: now,
    };

    const variant: LocalVariant = {
      id: variantId,
      productId,
      businessId: input.businessId,
      sku,
      barcode,
      barcodeNorm,
      attributes: {
        size: input.size.trim() || undefined,
        color: input.color.trim() || undefined,
      },
      mrpPaise: input.mrpPaise,
      pricePaise: input.pricePaise,
      minPricePaise: input.minPricePaise,
      costPaise: input.costPaise,
      reorderLevel: input.reorderLevel,
      imageId: input.variantImageId ?? null,
      active: true,
      createdAt: now,
      updatedAt: now,
    };

    await db.transaction(
      'rw',
      [db.products, db.variants, db.stockMovements, db.outbox],
      async () => {
        await db.products.put(product);
        await enqueueOutbox(
          db,
          'products',
          'upsert',
          product.id,
          product as unknown as Record<string, unknown>,
        );

        await db.variants.put(variant);
        await enqueueOutbox(
          db,
          'variants',
          'upsert',
          variant.id,
          variant as unknown as Record<string, unknown>,
        );

        if (!input.variantId && input.openingStock !== 0) {
          const movement: LocalStockMovement = {
            id: generateUuidV7(),
            businessId: input.businessId,
            variantId: variant.id,
            qtyDelta: input.openingStock,
            reason: 'opening',
            refId: null,
            note: 'Opening stock',
            createdBy: input.userId,
            deviceId: null,
            createdAt: now,
            updatedAt: now,
          };
          await db.stockMovements.put(movement);
          await enqueueOutbox(
            db,
            'stock_movements',
            'insert',
            movement.id,
            movement as unknown as Record<string, unknown>,
          );
        }
      },
    );

    return { product, variant };
  },

  async getProductDetail(productId: string, canViewCost: boolean) {
    const product = await db.products.get(productId);
    if (!product) return null;

    const [variants, cat, movements, billItems, auditRows] = await Promise.all([
      db.variants.where('productId').equals(productId).toArray(),
      product.categoryId ? db.categories.get(product.categoryId) : Promise.resolve(undefined),
      db.stockMovements.where('businessId').equals(product.businessId).toArray(),
      db.billItems.where('businessId').equals(product.businessId).toArray(),
      db.auditLog.where('businessId').equals(product.businessId).reverse().sortBy('createdAt'),
    ]);

    const variantIds = new Set(variants.map((v) => v.id));
    const onHandByVar = new Map<string, number>();
    const prodMovements: LocalStockMovement[] = [];
    for (const m of movements) {
      if (!variantIds.has(m.variantId)) continue;
      prodMovements.push(m);
      onHandByVar.set(m.variantId, (onHandByVar.get(m.variantId) ?? 0) + m.qtyDelta);
    }
    prodMovements.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const cutoff30d = Date.now() - 30 * 86400_000;
    let unitsSold30d = 0;
    let lastSoldAt: string | null = null;
    let usedInBills = false;
    for (const bi of billItems) {
      if (!variantIds.has(bi.variantId)) continue;
      usedInBills = true;
      if (Date.parse(bi.createdAt) >= cutoff30d) {
        unitsSold30d += bi.qty;
      }
      if (!lastSoldAt || bi.createdAt > lastSoldAt) {
        lastSoldAt = bi.createdAt;
      }
    }

    const priceHistory = auditRows.filter(
      (a) =>
        (a.action === 'variant_price_change' || a.action === 'product_update') &&
        (a.entityId === productId || variantIds.has(a.entityId ?? '')),
    );

    const safeVariants = variants.map((v) => ({
      variant: canViewCost ? v : { ...v, costPaise: undefined },
      onHand: onHandByVar.get(v.id) ?? 0,
    }));

    return {
      product,
      categoryName: cat && !cat.deletedAt ? cat.name : '',
      variants: safeVariants,
      movements: prodMovements.slice(0, 50),
      priceHistory: priceHistory.slice(0, 30),
      unitsSold30d,
      lastSoldAt,
      usedInBills,
    };
  },

  async updateProductDetails(input: {
    productId: string;
    name: string;
    brand: string;
    categoryId: string | null;
    modelNo?: string;
    description?: string;
    quickSell: boolean;
  }): Promise<LocalProduct> {
    const existing = await db.products.get(input.productId);
    if (!existing) throw new Error('items.errors.notFound');
    const cleanName = input.name.trim();
    if (!cleanName) throw new Error('items.errors.nameRequired');

    const now = new Date().toISOString();
    const updated: LocalProduct = {
      ...existing,
      name: cleanName,
      brand: input.brand.trim(),
      categoryId: input.categoryId || null,
      modelNo: input.modelNo?.trim() || undefined,
      description: input.description?.trim() || undefined,
      quickSell: input.quickSell,
      updatedAt: now,
    };

    await db.transaction('rw', [db.products, db.outbox], async () => {
      await db.products.put(updated);
      await enqueueOutbox(
        db,
        'products',
        'upsert',
        updated.id,
        updated as unknown as Record<string, unknown>,
      );
    });
    return updated;
  },

  async updateVariantDetails(input: {
    orgId: string;
    userId: string;
    variantId: string;
    sku: string;
    barcode: string;
    size?: string;
    color?: string;
    mrpPaise: number;
    pricePaise: number;
    minPricePaise: number;
    costPaise?: number;
    reorderLevel: number;
  }): Promise<LocalVariant> {
    const existing = await db.variants.get(input.variantId);
    if (!existing) throw new Error('items.errors.notFound');
    if (input.minPricePaise > input.pricePaise) {
      throw new Error('items.errors.minAbovePrice');
    }

    const barcode = input.barcode.trim() || existing.barcode;
    const barcodeNorm = normalizeBarcode(barcode) || null;
    const duplicate = await findActiveBarcodeOwner(existing.businessId, barcode, barcodeNorm);

    if (duplicate && duplicate.id !== existing.id) {
      throw new Error('items.errors.duplicateBarcode');
    }

    const now = new Date().toISOString();
    const updated: LocalVariant = {
      ...existing,
      sku: input.sku.trim() || barcode,
      barcode,
      barcodeNorm,
      attributes: {
        size: input.size?.trim() || undefined,
        color: input.color?.trim() || undefined,
      },
      mrpPaise: input.mrpPaise,
      pricePaise: input.pricePaise,
      minPricePaise: input.minPricePaise,
      costPaise: input.costPaise !== undefined ? input.costPaise : existing.costPaise,
      reorderLevel: input.reorderLevel,
      updatedAt: now,
    };

    const priceChanged =
      existing.pricePaise !== updated.pricePaise ||
      existing.mrpPaise !== updated.mrpPaise ||
      existing.minPricePaise !== updated.minPricePaise;

    await db.transaction('rw', [db.variants, db.auditLog, db.outbox], async () => {
      await db.variants.put(updated);
      await enqueueOutbox(
        db,
        'variants',
        'upsert',
        updated.id,
        updated as unknown as Record<string, unknown>,
      );

      if (priceChanged) {
        const audit: LocalAuditLog = {
          id: generateUuidV7(),
          orgId: input.orgId,
          businessId: existing.businessId,
          actor: input.userId,
          action: 'variant_price_change',
          entity: 'variant',
          entityId: updated.id,
          meta: {
            oldPricePaise: existing.pricePaise,
            newPricePaise: updated.pricePaise,
            oldMrpPaise: existing.mrpPaise,
            newMrpPaise: updated.mrpPaise,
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
      }
    });

    return updated;
  },

  async toggleProductActive(productId: string, active: boolean): Promise<void> {
    const prod = await db.products.get(productId);
    if (!prod) return;
    const now = new Date().toISOString();
    const updatedProd: LocalProduct = { ...prod, active, updatedAt: now };
    const variants = await db.variants.where('productId').equals(productId).toArray();

    await db.transaction('rw', [db.products, db.variants, db.outbox], async () => {
      await db.products.put(updatedProd);
      await enqueueOutbox(
        db,
        'products',
        'upsert',
        updatedProd.id,
        updatedProd as unknown as Record<string, unknown>,
      );
      for (const v of variants) {
        const uv = { ...v, active, updatedAt: now };
        await db.variants.put(uv);
        await enqueueOutbox(
          db,
          'variants',
          'upsert',
          uv.id,
          uv as unknown as Record<string, unknown>,
        );
      }
    });
  },

  async duplicateProductAsNew(productId: string): Promise<string> {
    const prod = await db.products.get(productId);
    if (!prod) throw new Error('items.errors.notFound');
    const variants = await db.variants.where('productId').equals(productId).toArray();
    const now = new Date().toISOString();
    const newProdId = generateUuidV7();
    const newProd: LocalProduct = {
      ...prod,
      id: newProdId,
      name: `${prod.name} (Copy)`,
      active: true,
      createdAt: now,
      updatedAt: now,
    };

    await db.transaction('rw', [db.products, db.variants, db.outbox], async () => {
      await db.products.put(newProd);
      await enqueueOutbox(
        db,
        'products',
        'upsert',
        newProd.id,
        newProd as unknown as Record<string, unknown>,
      );
      for (const v of variants) {
        const newBarcode = generateInternalBarcode();
        const nv: LocalVariant = {
          ...v,
          id: generateUuidV7(),
          productId: newProdId,
          barcode: newBarcode,
          barcodeNorm: normalizeBarcode(newBarcode) || null,
          sku: newBarcode,
          active: true,
          createdAt: now,
          updatedAt: now,
        };
        await db.variants.put(nv);
        await enqueueOutbox(
          db,
          'variants',
          'upsert',
          nv.id,
          nv as unknown as Record<string, unknown>,
        );
      }
    });

    return newProdId;
  },

  /**
   * Delete = hide everywhere and free the barcode. Rows stay (bill_items reference them),
   * so past bills, returns and reports keep the item. Synced like any other edit.
   */
  async deleteProduct(productId: string): Promise<void> {
    await this.toggleProductActive(productId, false);
  },

  /** Deleted items of a shop (newest first), so they can be found and restored. */
  async listDeletedProducts(
    businessId: string,
  ): Promise<Array<{ product: LocalProduct; barcodes: string[] }>> {
    const products = await db.products
      .where('businessId')
      .equals(businessId)
      .filter((p) => !p.active)
      .toArray();
    const rows = await Promise.all(
      products.map(async (product) => {
        const variants = await db.variants.where('productId').equals(product.id).toArray();
        return { product, barcodes: variants.map((v) => v.barcode).filter(Boolean) };
      }),
    );
    return rows.sort((a, b) => b.product.updatedAt.localeCompare(a.product.updatedAt));
  },

  /** Undo a delete, unless another item has taken one of its barcodes since. */
  async restoreProduct(productId: string): Promise<void> {
    const variants = await db.variants.where('productId').equals(productId).toArray();
    for (const v of variants) {
      const owner = await findActiveBarcodeOwner(v.businessId, v.barcode, v.barcodeNorm ?? null);
      if (owner && owner.productId !== productId) {
        throw new Error('items.errors.barcodeTakenOnRestore');
      }
    }
    await this.toggleProductActive(productId, true);
  },
};
