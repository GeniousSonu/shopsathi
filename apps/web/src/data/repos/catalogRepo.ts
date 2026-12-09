import { barcodeCandidates, generateUuidV7, normalizeBarcode } from '@tillivo/shared';
import {
  db,
  type LocalCategory,
  type LocalProduct,
  type LocalStockMovement,
  type LocalVariant,
} from '../../lib/db';
import { enqueueOutbox } from '../sync/syncEngine';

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

export const catalogRepo = {
  async listCategories(businessId: string): Promise<LocalCategory[]> {
    return db.categories.where('businessId').equals(businessId).sortBy('name');
  },

  async createCategory(businessId: string, name: string): Promise<LocalCategory> {
    const clean = name.trim();
    if (!clean) throw new Error('items.errors.categoryRequired');
    const now = new Date().toISOString();
    const cat: LocalCategory = {
      id: generateUuidV7(),
      businessId,
      name: clean,
      createdAt: now,
      updatedAt: now,
    };
    await db.transaction('rw', [db.categories, db.outbox], async () => {
      await db.categories.put(cat);
      await enqueueOutbox(
        db,
        'categories',
        'upsert',
        cat.id,
        cat as unknown as Record<string, unknown>,
      );
    });
    return cat;
  },

  async findVariantByBarcode(
    businessId: string,
    barcode: string,
    canViewCost: boolean,
  ): Promise<VariantWithProduct | null> {
    const candidates = barcodeCandidates(barcode);
    if (candidates.length === 0) return null;

    let variant: LocalVariant | undefined;
    for (const candidate of candidates) {
      variant = await db.variants
        .where('[businessId+barcodeNorm]')
        .equals([businessId, candidate])
        .first();
      if (variant && variant.active) break;
      variant = await db.variants
        .where('[businessId+barcode]')
        .equals([businessId, candidate])
        .first();
      if (variant && variant.active) break;
      variant = undefined;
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

    // Duplicate barcode protection per (businessId, barcodeNorm)
    const duplicate =
      (barcodeNorm
        ? await db.variants
            .where('[businessId+barcodeNorm]')
            .equals([input.businessId, barcodeNorm])
            .first()
        : undefined) ??
      (await db.variants
        .where('[businessId+barcode]')
        .equals([input.businessId, barcode])
        .first());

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
};
