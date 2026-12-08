import {
  IMAGE_LOCAL_CAP_BYTES,
  IMAGE_QUOTA_BYTES_PER_ORG,
  buildProductImagePaths,
  computeQuotaStatus,
  generateUuidV7,
} from '@tillivo/shared';
import type { ProcessedProductImage } from '../../device/imageProcessor';
import {
  db,
  type LocalImageBlob,
  type LocalProductImage,
} from '../../lib/db';
import { enqueueOutbox } from '../sync/syncEngine';

export interface SaveProductImageInput {
  orgId: string;
  businessId: string;
  productId: string | null;
  variantId: string | null;
  userId: string;
  processed: ProcessedProductImage;
}

export const imageRepo = {
  async saveProcessedImage(input: SaveProductImageInput): Promise<LocalProductImage> {
    const existing = await db.productImages
      .where('[businessId+sha256]')
      .equals([input.businessId, input.processed.sha256])
      .filter((img) => img.status !== 'rejected')
      .first();

    if (existing) {
      return existing;
    }

    const id = generateUuidV7();
    const now = new Date().toISOString();
    const { path, thumbPath } = buildProductImagePaths(
      input.orgId,
      input.businessId,
      id,
      input.processed.mime,
    );

    const meta: LocalProductImage = {
      id,
      orgId: input.orgId,
      businessId: input.businessId,
      productId: input.productId,
      variantId: input.variantId,
      path,
      thumbPath,
      bytes: input.processed.bytes,
      width: input.processed.width,
      height: input.processed.height,
      mime: input.processed.mime,
      sha256: input.processed.sha256,
      createdBy: input.userId,
      createdAt: now,
      updatedAt: now,
      status: 'pending',
    };

    const blobRow: LocalImageBlob = {
      id,
      orgId: input.orgId,
      businessId: input.businessId,
      productId: input.productId,
      mainBlob: input.processed.mainBlob,
      thumbBlob: input.processed.thumbBlob,
      status: 'local',
      attempts: 0,
      lastError: null,
      createdAt: now,
    };

    await db.transaction('rw', [db.productImages, db.localImages, db.outbox], async () => {
      await db.productImages.put(meta);
      await db.localImages.put(blobRow);
      await enqueueOutbox(
        db,
        'product_images',
        'insert',
        meta.id,
        meta as unknown as Record<string, unknown>,
      );
    });

    return meta;
  },

  async orphanImageIfUnused(imageId: string): Promise<void> {
    const [prodCount, varCount] = await Promise.all([
      db.products.where('imageId').equals(imageId).count(),
      db.variants.where('imageId').equals(imageId).count(),
    ]);
    if (prodCount + varCount > 0) return;

    const existing = await db.productImages.get(imageId);
    if (!existing || existing.status === 'orphaned') return;
    const updated: LocalProductImage = {
      ...existing,
      status: 'orphaned',
      updatedAt: new Date().toISOString(),
    };
    await db.transaction('rw', [db.productImages, db.outbox], async () => {
      await db.productImages.put(updated);
      await enqueueOutbox(
        db,
        'product_images',
        'upsert',
        updated.id,
        updated as unknown as Record<string, unknown>,
      );
    });
  },

  async evictOldMainBlobs(capBytes = IMAGE_LOCAL_CAP_BYTES): Promise<number> {
    const uploaded = await db.localImages
      .where('status')
      .equals('uploaded')
      .sortBy('createdAt');
    let total = uploaded.reduce((sum, r) => sum + (r.mainBlob?.size ?? 0), 0);
    let evicted = 0;
    for (const row of uploaded) {
      if (capBytes > 0 && total <= capBytes) break;
      if (!row.mainBlob) continue;
      total -= row.mainBlob.size ?? 0;
      await db.localImages.update(row.id, { mainBlob: null });
      evicted += 1;
    }
    return evicted;
  },

  async getStorageQuotaStatus(): Promise<{
    usedBytes: number;
    quotaBytes: number;
    percent: number;
    nearLimit: boolean;
    full: boolean;
  }> {
    const [metaRow, localRows] = await Promise.all([
      db.syncMeta.get('org_storage_bytes'),
      db.localImages.where('status').anyOf(['local', 'uploading', 'failed']).toArray(),
    ]);
    const remoteBytes = Number(metaRow?.value ?? 0);
    const pendingBytes = localRows.reduce(
      (sum, r) => sum + (r.mainBlob?.size ?? 0) + r.thumbBlob.size,
      0,
    );
    return computeQuotaStatus(remoteBytes + pendingBytes, IMAGE_QUOTA_BYTES_PER_ORG);
  },
};

