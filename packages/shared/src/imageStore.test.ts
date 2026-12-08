import { describe, expect, it } from 'vitest';
import {
  IMAGE_QUOTA_BYTES_PER_ORG,
  buildProductImagePaths,
  computeQuotaStatus,
  computeSquareCrop,
  detectImageMagicBytes,
  hasExifMarker,
} from './imageStore.js';

describe('imageStore helpers', () => {
  it('computes centered 1:1 square crop dimensions', () => {
    expect(computeSquareCrop(1200, 800)).toEqual({ sx: 200, sy: 0, size: 800 });
    expect(computeSquareCrop(800, 1200)).toEqual({ sx: 0, sy: 200, size: 800 });
    expect(computeSquareCrop(500, 500)).toEqual({ sx: 0, sy: 0, size: 500 });
  });

  it('builds deterministic product-images paths', () => {
    expect(buildProductImagePaths('org1', 'biz1', 'img1', 'image/webp')).toEqual({
      path: 'org1/biz1/products/img1.webp',
      thumbPath: 'org1/biz1/products/img1_t.webp',
    });
    expect(buildProductImagePaths('org1', 'biz1', 'img1', 'image/jpeg')).toEqual({
      path: 'org1/biz1/products/img1.jpg',
      thumbPath: 'org1/biz1/products/img1_t.jpg',
    });
  });

  it('computes quota thresholds at 80% nearLimit and 100% full', () => {
    const ok = computeQuotaStatus(10 * 1024 * 1024, IMAGE_QUOTA_BYTES_PER_ORG);
    expect(ok).toMatchObject({ percent: 10, nearLimit: false, full: false });

    const near = computeQuotaStatus(85 * 1024 * 1024, IMAGE_QUOTA_BYTES_PER_ORG);
    expect(near).toMatchObject({ percent: 85, nearLimit: true, full: false });

    const full = computeQuotaStatus(100 * 1024 * 1024, IMAGE_QUOTA_BYTES_PER_ORG);
    expect(full).toMatchObject({ percent: 100, nearLimit: true, full: true });
  });

  it('detects magic bytes and EXIF markers accurately', () => {
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
    ]);
    expect(detectImageMagicBytes(webp)).toBe('image/webp');
    expect(hasExifMarker(webp)).toBe(false);

    const jpegWithExif = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe1, 0x00, 0x10, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    ]);
    expect(detectImageMagicBytes(jpegWithExif)).toBe('image/jpeg');
    expect(hasExifMarker(jpegWithExif)).toBe(true);

    const cleanJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    expect(detectImageMagicBytes(cleanJpeg)).toBe('image/jpeg');
    expect(hasExifMarker(cleanJpeg)).toBe(false);

    expect(detectImageMagicBytes(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});

