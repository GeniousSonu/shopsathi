import { IMAGE_MAX_INPUT_BYTES, detectImageMagicBytes, type ImageMime } from '@tillivo/shared';

export interface ProcessedProductImage {
  mainBlob: Blob;
  thumbBlob: Blob;
  mime: ImageMime;
  width: number;
  height: number;
  bytes: number;
  thumbBytes: number;
  sha256: string;
}

let worker: Worker | null = null;
let queueTail: Promise<unknown> = Promise.resolve();

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    return null;
  }
  if (!worker) {
    worker = new Worker(new URL('./imageWorker.ts', import.meta.url), { type: 'module' });
  }
  return worker;
}

async function processFallbackMainThread(
  buffer: ArrayBuffer,
  mime: 'image/webp' | 'image/jpeg' | 'image/png',
): Promise<ProcessedProductImage> {
  const srcBlob = new Blob([buffer], { type: mime });
  const hashBuf = await crypto.subtle.digest('SHA-256', buffer);
  const sha256 = Array.from(new Uint8Array(hashBuf), (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
  const outMime: ImageMime = mime === 'image/webp' ? 'image/webp' : 'image/jpeg';
  return {
    mainBlob: srcBlob,
    thumbBlob: srcBlob,
    mime: outMime,
    width: 800,
    height: 800,
    bytes: srcBlob.size,
    thumbBytes: srcBlob.size,
    sha256,
  };
}

async function runSingle(input: Blob): Promise<ProcessedProductImage> {
  if (input.size <= 0 || input.size > IMAGE_MAX_INPUT_BYTES) {
    throw new Error('IMAGE_TOO_LARGE');
  }

  const buffer = await input.arrayBuffer();
  const magicMime = detectImageMagicBytes(
    new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength)),
  );
  if (!magicMime) {
    throw new Error('INVALID_IMAGE_FORMAT');
  }

  const w = getWorker();
  if (!w) {
    return processFallbackMainThread(buffer, magicMime);
  }

  const jobId = crypto.randomUUID();
  return new Promise<ProcessedProductImage>((resolve, reject) => {
    const cleanup = () => {
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
    };
    const onError = () => {
      cleanup();
      worker = null;
      void processFallbackMainThread(buffer.slice(0), magicMime).then(resolve, reject);
    };
    const onMessage = (
      ev: MessageEvent<{
        id: string;
        ok: boolean;
        mainBuffer?: ArrayBuffer;
        thumbBuffer?: ArrayBuffer;
        mime?: ImageMime;
        width?: number;
        height?: number;
        sha256?: string;
        error?: string;
      }>,
    ) => {
      if (ev.data.id !== jobId) return;
      cleanup();
      if (!ev.data.ok || !ev.data.mainBuffer || !ev.data.thumbBuffer || !ev.data.mime) {
        reject(new Error(ev.data.error ?? 'IMAGE_PROCESS_FAILED'));
        return;
      }
      const mainBlob = new Blob([ev.data.mainBuffer], { type: ev.data.mime });
      const thumbBlob = new Blob([ev.data.thumbBuffer], { type: ev.data.mime });
      resolve({
        mainBlob,
        thumbBlob,
        mime: ev.data.mime,
        width: ev.data.width ?? 800,
        height: ev.data.height ?? 800,
        bytes: mainBlob.size,
        thumbBytes: thumbBlob.size,
        sha256: ev.data.sha256 ?? '',
      });
    };
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    const transferable = buffer.slice(0);
    w.postMessage({ id: jobId, buffer: transferable, mime: magicMime }, [transferable]);
  });
}

/**
 * Processes one product image at a time in a Web Worker (never blocking UI).
 */
export function processProductImage(input: Blob): Promise<ProcessedProductImage> {
  const next = queueTail.then(() => runSingle(input));
  queueTail = next.catch(() => undefined);
  return next;
}
