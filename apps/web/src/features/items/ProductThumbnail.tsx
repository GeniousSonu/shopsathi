import { useEffect, useState } from 'react';
import { imageStore } from '../../data/storage/supabaseImageStore';
import { db } from '../../lib/db';

interface ProductThumbnailProps {
  imageId?: string | null;
  legacyUrl?: string | null;
  name: string;
  size?: 40 | 48 | 80 | 160;
  variant?: 'thumb' | 'main';
  className?: string;
}

export function ProductThumbnail({
  imageId,
  legacyUrl,
  name,
  size = 48,
  variant = 'thumb',
  className = '',
}: ProductThumbnailProps) {
  const [src, setSrc] = useState<string | null>(legacyUrl ?? null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    if (!imageId) {
      setSrc(legacyUrl ?? null);
      return;
    }

    const resolve = async () => {
      try {
        const local = await db.localImages.get(imageId);
        const blob = variant === 'main' ? (local?.mainBlob ?? local?.thumbBlob) : local?.thumbBlob;
        if (blob) {
          objectUrl = URL.createObjectURL(blob);
          if (active) setSrc(objectUrl);
          return;
        }
        const meta = await db.productImages.get(imageId);
        if (meta && meta.status === 'ready') {
          const remotePath = variant === 'main' ? meta.path : meta.thumbPath;
          if (active) setSrc(imageStore.getPublicUrl(remotePath));
          return;
        }
        if (active) setSrc(legacyUrl ?? null);
      } catch {
        if (active) setSrc(legacyUrl ?? null);
      }
    };

    void resolve();

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [imageId, legacyUrl, variant]);

  const letter = (name.trim().charAt(0) || '?').toUpperCase();
  const dimStyle = { width: size, height: size, minWidth: size, minHeight: size };

  if (!src) {
    return (
      <div
        aria-hidden="true"
        style={dimStyle}
        className={`rounded-md bg-surface-2 border border-border flex items-center justify-center font-semibold text-ink-2 select-none ${className}`}
      >
        {letter}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      style={dimStyle}
      className={`rounded-md object-cover border border-border bg-surface-2 shrink-0 ${className}`}
    />
  );
}

