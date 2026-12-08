import type { DominantColorChip, OcrLine, OcrResult } from '@tillivo/shared';
import { extractDominantColors } from '@tillivo/shared';
import { createWorker, type Worker as TesseractWorker } from 'tesseract.js';
import {
  assessImageQuality,
  invertRgbaPixels,
  shouldInvertForOcr,
  type OcrQualityAssessment,
} from './ocrQuality';

const IDLE_TERMINATE_MS = 60_000;
const OCR_TIMEOUT_MS = 4_000;
const MAX_OCR_WIDTH = 1024;

export interface OcrProgressEvent {
  progress: number; // 0..1
  status: string;
}

class SelfHostedTesseractEngine {
  readonly name = 'tesseract.js';
  private worker: TesseractWorker | null = null;
  private workerLang = 'eng';
  private initPromise: Promise<TesseractWorker> | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private progressListener: ((ev: OcrProgressEvent) => void) | null = null;

  setProgressListener(listener: ((ev: OcrProgressEvent) => void) | null): void {
    this.progressListener = listener;
  }

  private bumpIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      void this.terminate();
    }, IDLE_TERMINATE_MS);
  }

  private async ensureWorker(lang = 'eng'): Promise<TesseractWorker> {
    if (this.worker && this.workerLang === lang) {
      this.bumpIdleTimer();
      return this.worker;
    }
    if (this.worker && this.workerLang !== lang) {
      await this.terminate();
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      try {
        const w = await createWorker(lang, 1, {
          workerPath: '/ocr/worker.min.js',
          corePath: '/ocr',
          langPath: '/ocr/lang',
          workerBlobURL: false,
          cacheMethod: 'write',
          logger: (m) => {
            if (typeof m.progress === 'number' && this.progressListener) {
              this.progressListener({
                progress: Math.max(0, Math.min(1, m.progress)),
                status: m.status || 'recognizing',
              });
            }
          },
        });
        this.worker = w;
        this.workerLang = lang;
        this.bumpIdleTimer();
        return w;
      } catch {
        this.worker = null;
        throw new Error('OCR_NOT_READY');
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  async recognize(image: Blob | ImageBitmap | HTMLCanvasElement, lang = 'eng'): Promise<OcrResult> {
    const worker = await this.ensureWorker(lang);
    this.bumpIdleTimer();

    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('OCR_TIMEOUT')), OCR_TIMEOUT_MS);
    });

    const recognizePromise = (async () => {
      const { data } = await worker.recognize(image as Parameters<TesseractWorker['recognize']>[0]);
      const rawData = data as unknown as {
        text?: string;
        confidence?: number;
        lines?: Array<{
          text: string;
          confidence: number;
          bbox: { x0: number; y0: number; x1: number; y1: number };
          words?: Array<{
            text: string;
            confidence: number;
            bbox: { x0: number; y0: number; x1: number; y1: number };
          }>;
        }>;
      };
      const lines: OcrLine[] = (rawData.lines ?? []).map((l) => ({
        text: l.text,
        confidence: l.confidence,
        bbox: l.bbox,
        words: (l.words ?? []).map((w) => ({
          text: w.text,
          confidence: w.confidence,
          bbox: w.bbox,
        })),
      }));

      const fallbackLines: OcrLine[] =
        lines.length > 0
          ? lines
          : (rawData.text ?? '').split('\n').map((t, idx) => ({
              text: t,
              confidence: rawData.confidence ?? 80,
              bbox: { x0: 0, y0: idx * 30, x1: 400, y1: idx * 30 + 24 },
              words: [],
            }));

      return {
        text: rawData.text ?? '',
        meanConfidence: rawData.confidence ?? 0,
        lines: fallbackLines,
      };
    })();

    const res = await Promise.race([recognizePromise, timeoutPromise]);
    this.bumpIdleTimer();
    return res;
  }

  async terminate(): Promise<void> {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    const w = this.worker;
    this.worker = null;
    if (w) {
      try {
        await w.terminate();
      } catch {
        // ignore termination errors
      }
    }
  }
}

export const ocrEngine = new SelfHostedTesseractEngine();

export interface PreparedLabelFrame {
  ocrBlob: Blob;
  quality: OcrQualityAssessment;
  dominantColors: DominantColorChip[];
}

export async function prepareLabelFrame(
  source: HTMLCanvasElement | HTMLVideoElement | ImageBitmap,
): Promise<PreparedLabelFrame> {
  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source.width;
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source.height;

  const scale = srcW > MAX_OCR_WIDTH ? MAX_OCR_WIDTH / srcW : 1;
  const w = Math.max(16, Math.round(srcW * scale));
  const h = Math.max(16, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D unavailable');

  ctx.drawImage(source, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const quality = assessImageQuality(imgData.data, w, h);

  // Sample pixels for dominant product/label colors (stride 8)
  const samplePixels: Array<readonly [number, number, number]> = [];
  for (let i = 0; i < imgData.data.length; i += 32) {
    samplePixels.push([imgData.data[i]!, imgData.data[i + 1]!, imgData.data[i + 2]!]);
  }
  const dominantColors = extractDominantColors(samplePixels, 3);

  // Invert dark-background labels before OCR for better contrast
  if (shouldInvertForOcr(quality.metrics.meanLuma)) {
    const inverted = invertRgbaPixels(imgData.data);
    imgData.data.set(inverted);
    ctx.putImageData(imgData, 0, 0);
  }

  const ocrBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode label frame'))),
      'image/png',
    );
  });

  return { ocrBlob, quality, dominantColors };
}

let prefetched = false;

/**
 * Warms the browser/Workbox cache for self-hosted OCR assets during idle time.
 * Never blocks UI and fails silently when offline.
 */
export function scheduleOcrAssetPrefetch(): void {
  if (prefetched || typeof window === 'undefined' || !navigator.onLine) return;
  prefetched = true;

  const run = async () => {
    const urls = [
      '/ocr/worker.min.js',
      '/ocr/tesseract-core-simd.wasm.js',
      '/ocr/tesseract-core-simd.wasm',
      '/ocr/lang/eng.traineddata.gz',
    ];
    for (const url of urls) {
      try {
        await fetch(url, { cache: 'force-cache' });
      } catch {
        // ignore prefetch failure
      }
    }
  };

  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(() => void run(), { timeout: 5000 });
  } else {
    setTimeout(() => void run(), 2500);
  }
}
