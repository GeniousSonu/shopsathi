import {
  BarcodeDetector as PonyfillBarcodeDetector,
  prepareZXingModule,
} from 'barcode-detector/ponyfill';

const SUPPORTED_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'itf',
  'qr_code',
  'data_matrix',
] as const;

interface DetectorInstance {
  detect(source: ImageBitmap): Promise<Array<{ rawValue: string; format?: string }>>;
}

let detectorPromise: Promise<DetectorInstance> | null = null;

async function getDetector(): Promise<DetectorInstance> {
  if (detectorPromise) return detectorPromise;

  detectorPromise = (async () => {
    const NativeDetector = (
      self as unknown as {
        BarcodeDetector?: {
          new (opts?: { formats: readonly string[] }): DetectorInstance;
          getSupportedFormats?: () => Promise<string[]>;
        };
      }
    ).BarcodeDetector;

    if (NativeDetector) {
      try {
        const supported = NativeDetector.getSupportedFormats
          ? await NativeDetector.getSupportedFormats()
          : [];
        if (supported.includes('ean_13') && supported.includes('code_128')) {
          return new NativeDetector({ formats: SUPPORTED_FORMATS });
        }
      } catch {
        // Fall through to self-hosted WASM ponyfill
      }
    }

    // Configure self-hosted zxing-wasm reader (zero runtime CDN)
    prepareZXingModule({
      overrides: {
        locateFile: (file: string) => (file.endsWith('.wasm') ? '/scan/zxing_reader.wasm' : file),
      },
    });
    return new PonyfillBarcodeDetector({
      formats: [...SUPPORTED_FORMATS],
    }) as unknown as DetectorInstance;
  })();

  return detectorPromise;
}

export interface ScanWorkerRequest {
  id: number;
  bitmap: ImageBitmap;
}

export interface ScanWorkerResponse {
  id: number;
  results: Array<{ rawValue: string; format: string }>;
  error?: string;
}

self.onmessage = async (event: MessageEvent<ScanWorkerRequest>) => {
  const { id, bitmap } = event.data;
  try {
    const detector = await getDetector();
    const detected = await detector.detect(bitmap);
    const results = detected
      .filter((d) => Boolean(d.rawValue))
      .map((d) => ({
        rawValue: d.rawValue,
        format: String(d.format ?? 'unknown').toLowerCase(),
      }));
    const resp: ScanWorkerResponse = { id, results };
    self.postMessage(resp);
  } catch (err) {
    const resp: ScanWorkerResponse = {
      id,
      results: [],
      error: err instanceof Error ? err.message : 'DECODE_ERROR',
    };
    self.postMessage(resp);
  } finally {
    try {
      bitmap.close();
    } catch {
      // ignore
    }
  }
};

