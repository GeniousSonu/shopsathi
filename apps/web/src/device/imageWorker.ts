import {
  IMAGE_HARD_MAIN_BYTES,
  IMAGE_MAX_INPUT_PIXELS,
  IMAGE_TARGET_MAIN_BYTES,
  IMAGE_TARGET_THUMB_BYTES,
  computeSquareCrop,
  type ImageMime,
} from '@tillivo/shared';

interface WorkerInput {
  id: string;
  buffer: ArrayBuffer;
  mime: 'image/webp' | 'image/jpeg' | 'image/png';
}

async function encodeUnderBudget(
  canvas: OffscreenCanvas,
  mime: ImageMime,
  targetBytes: number,
  hardBytes: number,
): Promise<Blob> {
  let lo = 0.5;
  let hi = 0.92;
  let best: Blob | null = null;

  for (let i = 0; i < 6; i++) {
    const mid = (lo + hi) / 2;
    const blob = await canvas.convertToBlob({ type: mime, quality: mid });
    if (blob.size <= targetBytes) {
      best = blob;
      lo = mid;
    } else {
      if (!best || blob.size < best.size) best = blob;
      hi = mid;
    }
  }

  if (!best) {
    best = await canvas.convertToBlob({ type: mime, quality: 0.5 });
  }
  if (best.size > hardBytes) {
    const minBlob = await canvas.convertToBlob({ type: mime, quality: 0.5 });
    if (minBlob.size < best.size) best = minBlob;
  }
  return best;
}

self.onmessage = async (ev: MessageEvent<WorkerInput>) => {
  const { id, buffer, mime } = ev.data;
  try {
    const srcBlob = new Blob([buffer], { type: mime });
    // First probe dimensions without keeping a huge bitmap in RAM
    const probe = await createImageBitmap(srcBlob, { imageOrientation: 'from-image' });
    const srcW = probe.width;
    const srcH = probe.height;
    if (srcW * srcH > IMAGE_MAX_INPUT_PIXELS) {
      probe.close();
      throw new Error('IMAGE_TOO_LARGE_PIXELS');
    }

    const { sx, sy, size } = computeSquareCrop(srcW, srcH);
    const outSize = Math.min(800, size);

    const mainCanvas = new OffscreenCanvas(outSize, outSize);
    const mainCtx = mainCanvas.getContext('2d');
    if (!mainCtx) {
      probe.close();
      throw new Error('CANVAS_UNAVAILABLE');
    }
    mainCtx.drawImage(probe, sx, sy, size, size, 0, 0, outSize, outSize);

    const thumbCanvas = new OffscreenCanvas(160, 160);
    const thumbCtx = thumbCanvas.getContext('2d');
    if (!thumbCtx) {
      probe.close();
      throw new Error('CANVAS_UNAVAILABLE');
    }
    thumbCtx.drawImage(probe, sx, sy, size, size, 0, 0, 160, 160);
    probe.close();

    let outMime: ImageMime = 'image/webp';
    let mainBlob: Blob;
    try {
      mainBlob = await encodeUnderBudget(
        mainCanvas,
        'image/webp',
        IMAGE_TARGET_MAIN_BYTES,
        IMAGE_HARD_MAIN_BYTES,
      );
      if (mainBlob.type !== 'image/webp') {
        outMime = 'image/jpeg';
        mainBlob = await encodeUnderBudget(
          mainCanvas,
          'image/jpeg',
          IMAGE_TARGET_MAIN_BYTES,
          IMAGE_HARD_MAIN_BYTES,
        );
      }
    } catch {
      outMime = 'image/jpeg';
      mainBlob = await encodeUnderBudget(
        mainCanvas,
        'image/jpeg',
        IMAGE_TARGET_MAIN_BYTES,
        IMAGE_HARD_MAIN_BYTES,
      );
    }

    const thumbBlob = await encodeUnderBudget(
      thumbCanvas,
      outMime,
      IMAGE_TARGET_THUMB_BYTES,
      20 * 1024,
    );

    const mainBuf = await mainBlob.arrayBuffer();
    const thumbBuf = await thumbBlob.arrayBuffer();
    const hashBuf = await crypto.subtle.digest('SHA-256', mainBuf);
    const sha256 = Array.from(new Uint8Array(hashBuf), (b) => b.toString(16).padStart(2, '0')).join(
      '',
    );

    self.postMessage(
      {
        id,
        ok: true,
        mainBuffer: mainBuf,
        thumbBuffer: thumbBuf,
        mime: outMime,
        width: outSize,
        height: outSize,
        sha256,
      },
      { transfer: [mainBuf, thumbBuf] },
    );
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'IMAGE_PROCESS_FAILED',
    });
  }
};

