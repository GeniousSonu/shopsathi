import {
  isValidBarcodeChecksum,
  normalizeBarcode,
  requiresTwoReadConfirm,
} from '@tillivo/shared';
import { acquireCameraStream, releaseCameraStream } from './camera';
import type { ScanWorkerResponse } from './scannerWorker';

export interface ScanDetection {
  rawValue: string;
  normalized: string;
  format: string;
}

let sharedAudioCtx: AudioContext | null = null;

export function warmScanAudio(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
  } catch {
    // Ignore audio errors on restricted devices
  }
}

export function playScanBeep(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(45);
    }
    warmScanAudio();
    if (!sharedAudioCtx) return;
    const ctx = sharedAudioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1480;
    gain.gain.setValueAtTime(0.09, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.06);
  } catch {
    // Ignore audio errors on restricted devices
  }
}

export function isTorchSupported(stream: MediaStream | null): boolean {
  if (!stream) return false;
  const track = stream.getVideoTracks()[0];
  if (!track || typeof track.getCapabilities !== 'function') return false;
  try {
    const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
    return Boolean(caps.torch);
  } catch {
    return false;
  }
}

export async function toggleStreamTorch(
  stream: MediaStream | null,
  enabled: boolean,
): Promise<boolean> {
  if (!stream) return false;
  const track = stream.getVideoTracks()[0];
  if (!track) return false;
  try {
    await track.applyConstraints({
      advanced: [{ torch: enabled } as MediaTrackConstraintSet],
    });
    return true;
  } catch {
    return false;
  }
}

export interface ScannerHandle {
  stop: () => void;
  setTorch: (enabled: boolean) => Promise<boolean>;
  supportsTorch: () => boolean;
}

export interface StartScannerOptions {
  /** If true, keeps scanning after a match with a 1200ms per-code cooldown. */
  continuous?: boolean;
  /** Cooldown in ms between identical detections in continuous mode (default 1200). */
  cooldownMs?: number;
  onDetected: (detection: ScanDetection) => void;
  onStatusChange?: (status: 'ready' | 'scanning') => void;
  onError: (kind: 'permission_denied' | 'unavailable') => void;
}

/**
 * Starts supermarket-grade camera barcode scanning:
 * - Decodes in a dedicated Web Worker (BarcodeDetector + self-hosted zxing-wasm fallback)
 * - Drops stale frames (at most 1 decode in-flight)
 * - Enforces GS1 checksums on EAN/UPC/ITF and 2-read confirmation within 400ms for Code128/39/QR
 * - Stops all MediaStreamTracks & turns off torch immediately on stop()
 */
export async function startCameraScanner(
  videoEl: HTMLVideoElement,
  options: StartScannerOptions,
): Promise<ScannerHandle> {
  let active = true;
  let stream: MediaStream | null = null;
  let worker: Worker | null = null;
  let timerId = 0;
  let inFlight = false;
  let reqCounter = 0;
  let tickCount = 0;
  let torchOn = false;

  // 2-read confirmation tracker for symbologies without strong checksums
  let pendingConfirm: { value: string; format: string; ts: number } | null = null;
  const cooldownUntil = new Map<string, number>();

  const stop = () => {
    if (!active && !stream && !worker) return;
    active = false;
    if (timerId) {
      window.clearTimeout(timerId);
      timerId = 0;
    }
    if (worker) {
      try {
        worker.terminate();
      } catch {
        // ignore
      }
      worker = null;
    }
    if (stream) {
      if (torchOn) {
        void toggleStreamTorch(stream, false);
        torchOn = false;
      }
      releaseCameraStream('scanner');
      stream = null;
    }
    try {
      videoEl.srcObject = null;
    } catch {
      // ignore
    }
  };

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      options.onError('unavailable');
      return { stop, setTorch: async () => false, supportsTorch: () => false };
    }

    warmScanAudio();

    stream = await acquireCameraStream('scanner', {
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });

    if (!active) {
      stop();
      return { stop, setTorch: async () => false, supportsTorch: () => false };
    }

    videoEl.srcObject = stream;
    videoEl.setAttribute('playsinline', 'true');
    await videoEl.play().catch(() => undefined);

    options.onStatusChange?.('ready');

    if (typeof Worker !== 'undefined' && typeof createImageBitmap === 'function') {
      worker = new Worker(new URL('./scannerWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<ScanWorkerResponse>) => {
        inFlight = false;
        if (!active) return;

        const now = Date.now();
        for (const res of event.data.results) {
          const norm = normalizeBarcode(res.rawValue);
          if (!norm) continue;
          if (!isValidBarcodeChecksum(norm, res.format)) {
            continue;
          }

          if (requiresTwoReadConfirm(res.format)) {
            if (
              !pendingConfirm ||
              pendingConfirm.value !== norm ||
              now - pendingConfirm.ts > 400
            ) {
              pendingConfirm = { value: norm, format: res.format, ts: now };
              options.onStatusChange?.('scanning');
              continue;
            }
            pendingConfirm = null;
          }

          const cooldown = options.cooldownMs ?? 1200;
          const prevUntil = cooldownUntil.get(norm) ?? 0;
          if (now < prevUntil) {
            continue;
          }
          cooldownUntil.set(norm, now + cooldown);

          if (!options.continuous) {
            stop();
          }
          options.onDetected({
            rawValue: res.rawValue,
            normalized: norm,
            format: res.format,
          });
          return;
        }
      };

      worker.onerror = () => {
        inFlight = false;
      };
    }

    const scheduleNext = () => {
      if (!active) return;
      timerId = window.setTimeout(() => {
        void tick();
      }, 65);
    };

    const tick = async () => {
      if (!active) return;
      if (!worker || inFlight || videoEl.readyState < 2 || videoEl.videoWidth === 0) {
        scheduleNext();
        return;
      }

      inFlight = true;
      tickCount++;
      try {
        const vw = videoEl.videoWidth;
        const vh = videoEl.videoHeight;
        // Alternate between central ROI crop (fast 1D barcode lock) and full frame (wide QR/labels)
        const useRoi = tickCount % 3 !== 0 && vw >= 320 && vh >= 240;
        let bitmap: ImageBitmap;
        if (useRoi) {
          const rw = Math.round(vw * 0.78);
          const rh = Math.round(vh * 0.56);
          const rx = Math.round((vw - rw) / 2);
          const ry = Math.round((vh - rh) / 2);
          bitmap = await createImageBitmap(videoEl, rx, ry, rw, rh);
        } else {
          bitmap = await createImageBitmap(videoEl);
        }
        if (!active || !worker) {
          bitmap.close();
          inFlight = false;
          return;
        }
        const id = ++reqCounter;
        worker.postMessage({ id, bitmap }, [bitmap]);
      } catch {
        inFlight = false;
      }
      scheduleNext();
    };

    scheduleNext();

    return {
      stop,
      setTorch: async (enabled: boolean) => {
        const ok = await toggleStreamTorch(stream, enabled);
        if (ok) torchOn = enabled;
        return ok;
      },
      supportsTorch: () => isTorchSupported(stream),
    };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      options.onError('permission_denied');
    } else {
      options.onError('unavailable');
    }
    stop();
    return { stop, setTorch: async () => false, supportsTorch: () => false };
  }
}

/**
 * Decodes a barcode from a static image file/blob using the same worker pipeline.
 */
export async function decodeBarcodeFromBlob(blob: Blob): Promise<ScanDetection | null> {
  if (typeof Worker === 'undefined' || typeof createImageBitmap !== 'function') {
    return null;
  }
  const bitmap = await createImageBitmap(blob);
  const worker = new Worker(new URL('./scannerWorker.ts', import.meta.url), { type: 'module' });
  try {
    const results = await new Promise<Array<{ rawValue: string; format: string }>>((resolve) => {
      const timeout = window.setTimeout(() => resolve([]), 5000);
      worker.onmessage = (e: MessageEvent<ScanWorkerResponse>) => {
        window.clearTimeout(timeout);
        resolve(e.data.results);
      };
      worker.onerror = () => {
        window.clearTimeout(timeout);
        resolve([]);
      };
      worker.postMessage({ id: 1, bitmap }, [bitmap]);
    });

    for (const res of results) {
      const norm = normalizeBarcode(res.rawValue);
      if (norm && isValidBarcodeChecksum(norm, res.format)) {
        return { rawValue: res.rawValue, normalized: norm, format: res.format };
      }
    }
    return null;
  } finally {
    worker.terminate();
  }
}
