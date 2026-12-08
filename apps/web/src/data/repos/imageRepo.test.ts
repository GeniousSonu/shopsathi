import { describe, expect, it } from 'vitest';
import { db } from '../../lib/db';
import { imageRepo } from './imageRepo';

describe('imageRepo offline storage, dedup, and eviction', () => {
  it('saves processed image atomically, deduplicates by sha256, and never evicts un-uploaded blobs', async () => {
    const orgId = '11111111-1111-4111-8111-111111111111';
    const bizId = '22222222-2222-4222-8222-222222222222';
    const userId = '33333333-3333-4333-8333-333333333333';
    const mainBlob = new Blob([new Uint8Array(4096)], { type: 'image/webp' });
    const thumbBlob = new Blob([new Uint8Array(512)], { type: 'image/webp' });

    const first = await imageRepo.saveProcessedImage({
      orgId,
      businessId: bizId,
      productId: null,
      variantId: null,
      userId,
      processed: {
        mainBlob,
        thumbBlob,
        mime: 'image/webp',
        width: 800,
        height: 800,
        bytes: mainBlob.size,
        thumbBytes: thumbBlob.size,
        sha256: 'deadbeef1234',
      },
    });

    const dup = await imageRepo.saveProcessedImage({
      orgId,
      businessId: bizId,
      productId: null,
      variantId: null,
      userId,
      processed: {
        mainBlob,
        thumbBlob,
        mime: 'image/webp',
        width: 800,
        height: 800,
        bytes: mainBlob.size,
        thumbBytes: thumbBlob.size,
        sha256: 'deadbeef1234',
      },
    });

    expect(dup.id).toBe(first.id);
    expect(await db.outbox.where('table').equals('product_images').count()).toBe(1);

    // Local (un-uploaded) blob must NEVER be evicted even with cap = 0
    const evictedLocal = await imageRepo.evictOldMainBlobs(0);
    expect(evictedLocal).toBe(0);
    expect((await db.localImages.get(first.id))?.mainBlob).not.toBeNull();

    // Once uploaded, mainBlob can be evicted while thumbBlob stays permanently
    await db.localImages.update(first.id, { status: 'uploaded' });
    const evictedUploaded = await imageRepo.evictOldMainBlobs(0);
    expect(evictedUploaded).toBe(1);
    const after = await db.localImages.get(first.id);
    expect(after?.mainBlob).toBeNull();
    expect(after?.thumbBlob).toBeTruthy();
  });
});

