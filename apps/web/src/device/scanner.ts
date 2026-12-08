import { acquireCameraStream, releaseCameraStream } from './camera';

export interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats: string[] }) => BarcodeDetectorLike;
  }
}

export function playScanBeep(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(50);
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1200;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
    setTimeout(() => void ctx.close(), 150);
  } catch {
    // Ignore audio errors on restricted devices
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
}

/**
 * Starts camera barcode scanning using native BarcodeDetector if available,
 * falling back to lazy-loaded @zxing/browser.
 */
export async function startCameraScanner(
  videoEl: HTMLVideoElement,
  onDetected: (code: string) => void,
  onError: (kind: 'permission_denied' | 'unavailable') => void,
): Promise<ScannerHandle> {
  let active = true;
  let stream: MediaStream | null = null;
  let rafId = 0;
  let zxingControls: { stop: () => void } | null = null;

  const stop = () => {
    active = false;
    if (rafId) cancelAnimationFrame(rafId);
    if (zxingControls) {
      zxingControls.stop();
      zxingControls = null;
    }
    if (stream) {
      releaseCameraStream('scanner');
      stream = null;
    }
  };

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      onError('unavailable');
      return { stop, setTorch: async () => false };
    }

    stream = await acquireCameraStream('scanner', {
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });

    if (!active) {
      stop();
      return { stop, setTorch: async () => false };
    }

    videoEl.srcObject = stream;
    await videoEl.play();

    if (typeof window !== 'undefined' && window.BarcodeDetector) {
      const detector = new window.BarcodeDetector({
        formats: ['ean_13', 'ean_8', 'upc_a', 'code_128', 'code_39', 'qr_code'],
      });
      const tick = async () => {
        if (!active) return;
        try {
          if (videoEl.readyState >= 2) {
            const results = await detector.detect(videoEl);
            const first = results[0];
            if (first?.rawValue) {
              onDetected(first.rawValue);
            }
          }
        } catch {
          // Ignore transient frame decode errors
        }
        if (active) {
          rafId = requestAnimationFrame(() => void tick());
        }
      };
      rafId = requestAnimationFrame(() => void tick());
    } else {
      const { BrowserMultiFormatReader } = await import('@zxing/browser');
      if (!active) {
        stop();
        return { stop, setTorch: async () => false };
      }
      const reader = new BrowserMultiFormatReader();
      zxingControls = await reader.decodeFromStream(stream, videoEl, (result) => {
        if (result && active) {
          onDetected(result.getText());
        }
      });
    }

    return {
      stop,
      setTorch: (enabled) => toggleStreamTorch(stream, enabled),
    };
  } catch (err) {
    stop();
    const name = err instanceof Error ? err.name : '';
    onError(
      name === 'NotAllowedError' || name === 'PermissionDeniedError'
        ? 'permission_denied'
        : 'unavailable',
    );
    return { stop, setTorch: async () => false };
  }
}
