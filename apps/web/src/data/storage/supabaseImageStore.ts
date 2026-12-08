import type { ImageMime, ImageStore, SignedUploadUrlsResponse } from '@tillivo/shared';
import { supabase, supabaseUrl } from '../../lib/supabase';

export class ImageUploadError extends Error {
  code: string;
  isEnvironment: boolean;

  constructor(message: string, code: string, isEnvironment: boolean) {
    super(message);
    this.code = code;
    this.isEnvironment = isEnvironment;
  }
}

export class SupabaseImageStore implements ImageStore {
  async requestUploadUrls(input: {
    imageId: string;
    businessId: string;
    bytes: number;
    thumbBytes: number;
    mime: ImageMime;
  }): Promise<SignedUploadUrlsResponse> {
    if (!supabase) {
      throw new ImageUploadError('Supabase not configured', 'NO_SUPABASE', true);
    }

    const { data, error } = await supabase.functions.invoke('image_upload_url', {
      body: {
        image_id: input.imageId,
        business_id: input.businessId,
        bytes: input.bytes,
        thumb_bytes: input.thumbBytes,
        mime: input.mime,
      },
    });

    if (error || !data || (data as { error?: string }).error) {
      const errObj = (data as { error?: string; code?: string } | null) ?? {};
      const code = errObj.code ?? 'UPLOAD_URL_FAILED';
      const isDataErr =
        code === 'QUOTA_EXCEEDED' ||
        code === 'PERMISSION_DENIED' ||
        code === 'PLAN_EXPIRED' ||
        code === 'INVALID_IMAGE_PARAMS';
      throw new ImageUploadError(
        errObj.error ?? error?.message ?? 'Failed to get upload URL',
        code,
        !isDataErr,
      );
    }

    return data as SignedUploadUrlsResponse;
  }

  async uploadToSignedUrl(url: string, blob: Blob, mime: ImageMime): Promise<void> {
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': mime },
      body: blob,
    });
    if (!res.ok) {
      throw new ImageUploadError(`Storage PUT failed (${res.status})`, 'STORAGE_PUT_FAILED', true);
    }
  }

  async confirmUpload(
    imageId: string,
  ): Promise<{ status: string; bytes?: number; orgUsedBytes?: number }> {
    if (!supabase) {
      throw new ImageUploadError('Supabase not configured', 'NO_SUPABASE', true);
    }
    const { data, error } = await supabase.functions.invoke('image_confirm', {
      body: { image_id: imageId },
    });
    if (error || !data || (data as { error?: string }).error) {
      const errObj = (data as { error?: string; code?: string } | null) ?? {};
      const code = errObj.code ?? 'CONFIRM_FAILED';
      const isDataErr =
        code === 'SIZE_EXCEEDED' ||
        code === 'INVALID_IMAGE_MIME' ||
        code === 'MISSING_OBJECT' ||
        code === 'PERMISSION_DENIED';
      throw new ImageUploadError(
        errObj.error ?? error?.message ?? 'Image confirm failed',
        code,
        !isDataErr,
      );
    }
    return data as { status: string; bytes?: number; orgUsedBytes?: number };
  }

  getPublicUrl(path: string): string {
    const base = supabaseUrl ?? '';
    return `${base}/storage/v1/object/public/product-images/${path}`;
  }
}

export const imageStore: ImageStore = new SupabaseImageStore();
