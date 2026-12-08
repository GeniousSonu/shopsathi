export const IMAGE_QUOTA_BYTES_PER_ORG = 100 * 1024 * 1024; // 100 MB
export const IMAGE_LOCAL_CAP_BYTES = 150 * 1024 * 1024; // 150 MB
export const IMAGE_TARGET_MAIN_BYTES = 80 * 1024; // 80 KB target
export const IMAGE_HARD_MAIN_BYTES = 100 * 1024; // 100 KB hard ceiling
export const IMAGE_TARGET_THUMB_BYTES = 8 * 1024; // 8 KB thumb target
export const IMAGE_MAX_INPUT_BYTES = 20 * 1024 * 1024; // 20 MB input limit
export const IMAGE_MAX_INPUT_PIXELS = 64_000_000; // 64 MP cap

export type ImageMime = 'image/webp' | 'image/jpeg';

export interface SignedUploadUrlsResponse {
  path: string;
  thumbPath: string;
  mainUploadUrl: string;
  thumbUploadUrl: string;
  quotaBytes: number;
  usedBytes: number;
}

export interface ImageStore {
  requestUploadUrls(input: {
    imageId: string;
    businessId: string;
    bytes: number;
    thumbBytes: number;
    mime: ImageMime;
  }): Promise<SignedUploadUrlsResponse>;
  uploadToSignedUrl(url: string, blob: Blob, mime: ImageMime): Promise<void>;
  confirmUpload(
    imageId: string,
  ): Promise<{ status: string; bytes?: number; orgUsedBytes?: number }>;
  getPublicUrl(path: string): string;
}

export function buildProductImagePaths(
  orgId: string,
  businessId: string,
  imageId: string,
  mime: ImageMime,
): { path: string; thumbPath: string } {
  const ext = mime === 'image/webp' ? 'webp' : 'jpg';
  return {
    path: `${orgId}/${businessId}/products/${imageId}.${ext}`,
    thumbPath: `${orgId}/${businessId}/products/${imageId}_t.${ext}`,
  };
}

export function computeSquareCrop(
  width: number,
  height: number,
): { sx: number; sy: number; size: number } {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const size = Math.min(w, h);
  return {
    sx: Math.floor((w - size) / 2),
    sy: Math.floor((h - size) / 2),
    size,
  };
}

export function computeQuotaStatus(
  usedBytes: number,
  quotaBytes = IMAGE_QUOTA_BYTES_PER_ORG,
): {
  usedBytes: number;
  quotaBytes: number;
  percent: number;
  nearLimit: boolean;
  full: boolean;
} {
  const safeUsed = Math.max(0, usedBytes);
  const safeQuota = Math.max(1, quotaBytes);
  const percent = Math.min(100, Math.round((safeUsed / safeQuota) * 100));
  return {
    usedBytes: safeUsed,
    quotaBytes: safeQuota,
    percent,
    nearLimit: safeUsed >= safeQuota * 0.8,
    full: safeUsed >= safeQuota,
  };
}

export function detectImageMagicBytes(
  bytes: Uint8Array,
): 'image/webp' | 'image/jpeg' | 'image/png' | null {
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  return null;
}

export function hasExifMarker(bytes: Uint8Array): boolean {
  // Check JPEG APP1 (0xFF 0xE1 "Exif")
  for (let i = 0; i + 7 < bytes.length; i++) {
    if (
      bytes[i] === 0xff &&
      bytes[i + 1] === 0xe1 &&
      bytes[i + 4] === 0x45 &&
      bytes[i + 5] === 0x78 &&
      bytes[i + 6] === 0x69 &&
      bytes[i + 7] === 0x66
    ) {
      return true;
    }
  }
  // Check WebP RIFF EXIF chunk ("EXIF")
  for (let i = 12; i + 3 < bytes.length; i++) {
    if (
      bytes[i] === 0x45 &&
      bytes[i + 1] === 0x58 &&
      bytes[i + 2] === 0x49 &&
      bytes[i + 3] === 0x46
    ) {
      return true;
    }
  }
  return false;
}
