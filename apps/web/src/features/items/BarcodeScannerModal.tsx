import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { classifyNonProductQr, type NonProductQrKind } from '@tillivo/shared';
import {
  AlertCircle,
  CheckCircle2,
  Flashlight,
  Image as ImageIcon,
  Keyboard,
  PlusCircle,
  RefreshCw,
  ScanBarcode,
  X,
} from 'lucide-react';
import {
  decodeBarcodeFromBlob,
  playScanBeep,
  startCameraScanner,
  type ScannerHandle,
} from '../../device/scanner';

export type ScanFeedback =
  | { status: 'added'; productName: string; detail?: string }
  | { status: 'not_found'; code: string }
  | { status: 'captured'; code: string };

type ScannerUiState =
  | 'ready'
  | 'scanning'
  | 'added'
  | 'captured'
  | 'not_found'
  | 'non_product_qr'
  | 'camera_error';

interface BarcodeScannerModalProps {
  open: boolean;
  /**
   * When true, offers a "Scan many items" toggle so billing cashiers can
   * either single-shot (default: closes immediately on match) or scan continuously.
   */
  allowContinuous?: boolean;
  /**
   * Legacy prop kept compatible: when true without allowContinuous, pauses on result card.
   */
  pauseAfterScan?: boolean;
  onScan: (code: string) => Promise<ScanFeedback | void> | ScanFeedback | void;
  onAddMissingItem?: (code: string) => void;
  onClose: () => void;
}

const INACTIVITY_TIMEOUT_MS = 45_000;

export function BarcodeScannerModal({
  open,
  allowContinuous = false,
  pauseAfterScan = false,
  onScan,
  onAddMissingItem,
  onClose,
}: BarcodeScannerModalProps) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const handleRef = useRef<ScannerHandle | null>(null);
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  const processingRef = useRef(false);
  const scanActiveRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const inactivityTimerRef = useRef<number>(0);

  onScanRef.current = onScan;
  onCloseRef.current = onClose;

  const [scanSessionKey, setScanSessionKey] = useState(0);
  const [uiState, setUiState] = useState<ScannerUiState>('ready');
  const [scanMany, setScanMany] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [cameraError, setCameraError] = useState<'permission_denied' | 'unavailable' | null>(null);
  const [nonProductKind, setNonProductKind] = useState<NonProductQrKind | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
  const [continuousToast, setContinuousToast] = useState<string | null>(null);

  const clearInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current) {
      window.clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = 0;
    }
  }, []);

  const stopCamera = useCallback(() => {
    clearInactivityTimer();
    scanActiveRef.current = false;
    handleRef.current?.stop();
    handleRef.current = null;
    setTorchOn(false);
    setTorchSupported(false);
  }, [clearInactivityTimer]);

  const resetInactivityTimer = useCallback(() => {
    clearInactivityTimer();
    inactivityTimerRef.current = window.setTimeout(() => {
      stopCamera();
      onCloseRef.current();
    }, INACTIVITY_TIMEOUT_MS);
  }, [clearInactivityTimer, stopCamera]);

  const handleDetectedCode = async (rawCode: string) => {
    const code = rawCode.trim();
    if (!code || processingRef.current) return;

    const qrKind = classifyNonProductQr(code);
    if (qrKind) {
      stopCamera();
      setNonProductKind(qrKind);
      setUiState('non_product_qr');
      return;
    }

    const now = Date.now();
    if (lastScanRef.current.code === code && now - lastScanRef.current.at < 1200) {
      return;
    }

    processingRef.current = true;
    lastScanRef.current = { code, at: now };
    resetInactivityTimer();
    setUiState('scanning');

    if (!scanMany) {
      // Single-shot default: immediately stop camera stream (< 100ms) so duplicate scans cannot occur
      stopCamera();
    }
    playScanBeep();

    try {
      const result = await onScanRef.current(code);

      if (result && result.status === 'not_found') {
        stopCamera();
        setFeedback(result);
        setUiState('not_found');
        return;
      }
      if (result && result.status === 'added') {
        setFeedback(result);
        if (scanMany) {
          setContinuousToast(
            `${result.productName}${result.detail ? ` (${result.detail})` : ''}`,
          );
          setUiState('ready');
          return;
        }
        // If allowContinuous is enabled but user hasn't checked "Scan many items",
        // or if legacy pauseAfterScan is set, pause on result card
        if (pauseAfterScan || allowContinuous) {
          setUiState('added');
          return;
        }
        onCloseRef.current();
        return;
      }
      const captured: ScanFeedback = result ?? { status: 'captured', code };
      setFeedback(captured);
      if (scanMany) {
        setContinuousToast(code);
        setUiState('ready');
        return;
      }
      setUiState('captured');
      onCloseRef.current();
    } catch (err) {
      // Handle unexpected errors from onScan callback
      const errorCode = err instanceof Error ? err.message : 'scan.error';
      stopCamera();
      setFeedback({ status: 'not_found', code: errorCode });
      setUiState('not_found');
    } finally {
      processingRef.current = false;
    }
  };

  const handleDetectedCodeRef = useRef<(code: string) => Promise<void>>(async () => {});
  handleDetectedCodeRef.current = handleDetectedCode;

  useEffect(() => {
    if (!open) {
      stopCamera();
      processingRef.current = false;
      setFeedback(null);
      setCameraError(null);
      setNonProductKind(null);
      setContinuousToast(null);
      setUiState('ready');
      return;
    }

    setCameraError(null);
    setFeedback(null);
    setNonProductKind(null);
    setUiState('ready');
    processingRef.current = false;
    scanActiveRef.current = true;
    let cancelled = false;

    const onVisibility = () => {
      if (document.hidden) {
        stopCamera();
        onCloseRef.current();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    resetInactivityTimer();

    const init = async () => {
      if (!videoRef.current) return;
      const handle = await startCameraScanner(videoRef.current, {
        continuous: scanMany,
        cooldownMs: 1200,
        onDetected: (detection) => {
          void handleDetectedCodeRef.current(detection.normalized);
        },
        onStatusChange: (status) => {
          if (!cancelled && scanActiveRef.current) {
            setUiState(status);
          }
        },
        onError: (errKind) => {
          if (!cancelled && scanActiveRef.current) {
            setCameraError(errKind);
            setUiState('camera_error');
          }
        },
      });
      if (cancelled || !scanActiveRef.current) {
        handle.stop();
      } else {
        handleRef.current = handle;
        setTorchSupported(handle.supportsTorch());
      }
    };

    void init();
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      stopCamera();
    };
  }, [open, scanSessionKey, scanMany, resetInactivityTimer, stopCamera]);

  if (!open) return null;

  const handleRestartScan = () => {
    lastScanRef.current = { code: '', at: 0 };
    setFeedback(null);
    setCameraError(null);
    setNonProductKind(null);
    setUiState('ready');
    setScanSessionKey((k) => k + 1);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    setManualCode('');
    void handleDetectedCode(clean);
  };

  const handleTorchToggle = async () => {
    const next = !torchOn;
    const ok = await handleRef.current?.setTorch(next);
    if (ok) setTorchOn(next);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const detection = await decodeBarcodeFromBlob(file);
    if (detection) {
      await handleDetectedCode(detection.normalized);
    } else {
      stopCamera();
      setFeedback({ status: 'not_found', code: file.name });
      setUiState('not_found');
    }
  };

  const statusPill = (() => {
    switch (uiState) {
      case 'ready':
        return { text: t('scanner.stateReady'), cls: 'bg-surface/90 text-ink' };
      case 'scanning':
        return { text: t('scanner.stateScanning'), cls: 'bg-accent text-on-accent' };
      case 'added':
        return { text: t('scanner.stateAdded'), cls: 'bg-success text-on-accent' };
      case 'captured':
        return { text: t('scanner.stateCaptured'), cls: 'bg-success text-on-accent' };
      case 'not_found':
        return { text: t('scanner.stateNotFound'), cls: 'bg-danger text-on-accent' };
      case 'non_product_qr':
        return { text: t('scanner.stateNonProductQr'), cls: 'bg-warning text-ink' };
      case 'camera_error':
        return { text: t('scanner.stateCameraError'), cls: 'bg-warning text-ink' };
    }
  })();

  const showLiveView = uiState === 'ready' || uiState === 'scanning';

  return (
    <div
      className="fixed inset-0 z-50 bg-ink flex flex-col justify-between text-on-ink"
      role="dialog"
      aria-modal="true"
      aria-label={t('scanner.title')}
    >
      <div className="flex items-center justify-between gap-2 p-4">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-heading truncate">{t('scanner.title')}</span>
          <span
            data-testid="scanner-status-pill"
            className={`rounded-full px-2.5 py-0.5 text-caption font-semibold ${statusPill.cls}`}
          >
            {statusPill.text}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          aria-label={t('scanner.close')}
          className="inline-flex items-center justify-center rounded-md border border-border-strong min-h-touch min-w-touch px-3 text-on-accent shrink-0"
        >
          <X className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      {continuousToast && showLiveView && (
        <div className="mx-4 rounded-md bg-success px-3 py-2 text-label font-semibold text-on-accent text-center">
          {t('scanner.addedBanner', { item: continuousToast })}
        </div>
      )}

      <div className="relative flex-1 flex items-center justify-center overflow-hidden px-4">
        {uiState === 'camera_error' && cameraError && (
          <div className="max-w-sm rounded-md bg-surface p-5 text-ink space-y-2 text-center">
            <AlertCircle className="h-8 w-8 mx-auto text-danger" aria-hidden="true" />
            <h2 className="text-heading text-ink">
              {cameraError === 'permission_denied'
                ? t('scanner.permissionTitle')
                : t('scanner.unavailableTitle')}
            </h2>
            <p className="text-label text-ink-2">
              {cameraError === 'permission_denied'
                ? t('scanner.permissionHelp')
                : t('scanner.unavailableHelp')}
            </p>
            <button
              type="button"
              onClick={handleRestartScan}
              className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-surface-2 px-4 min-h-touch text-label font-medium text-ink"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>{t('scanner.retryCamera')}</span>
            </button>
          </div>
        )}

        {uiState === 'non_product_qr' && (
          <div
            data-testid="scanner-non-product-qr-card"
            className="w-full max-w-sm rounded-md bg-surface p-5 text-ink space-y-4 text-center border border-warning"
          >
            <AlertCircle className="h-10 w-10 mx-auto text-warning" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="text-heading text-ink">{t('scanner.stateNonProductQr')}</h2>
              <p className="text-label text-ink-2">
                {nonProductKind === 'upi'
                  ? t('scanner.nonProductQrUpi')
                  : t('scanner.nonProductQrGeneric')}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={handleRestartScan}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-touch px-4 text-label font-semibold text-on-accent"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>{t('scanner.scanAgain')}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 inline-flex items-center justify-center rounded-md border border-border bg-surface min-h-touch px-4 text-label font-medium text-ink"
              >
                {t('scanner.close')}
              </button>
            </div>
          </div>
        )}

        {uiState === 'added' && feedback?.status === 'added' && (
          <div
            data-testid="scanner-added-card"
            className="w-full max-w-sm rounded-md bg-surface p-5 text-ink space-y-4 text-center border border-success"
          >
            <CheckCircle2 className="h-10 w-10 mx-auto text-success" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-label font-semibold text-success">{t('scanner.stateAdded')}</p>
              <h2 className="text-heading text-ink">{feedback.productName}</h2>
              {feedback.detail && (
                <p className="text-body font-semibold text-ink tabular-nums">{feedback.detail}</p>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={handleRestartScan}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-touch px-4 text-label font-semibold text-on-accent"
              >
                <ScanBarcode className="h-5 w-5" aria-hidden="true" />
                <span>{t('scanner.scanNext')}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 inline-flex items-center justify-center rounded-md border border-border bg-surface min-h-touch px-4 text-label font-medium text-ink"
              >
                {t('scanner.done')}
              </button>
            </div>
          </div>
        )}

        {uiState === 'not_found' && feedback?.status === 'not_found' && (
          <div
            data-testid="scanner-not-found-card"
            className="w-full max-w-sm rounded-md bg-surface p-5 text-ink space-y-4 text-center border border-danger"
          >
            <AlertCircle className="h-10 w-10 mx-auto text-danger" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="text-heading text-ink">{t('scanner.stateNotFound')}</h2>
              <p className="text-label text-ink-2">
                {t('scanner.notFoundMessage', { code: feedback.code })}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              {onAddMissingItem && (
                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    onAddMissingItem(feedback.code);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-touch px-4 text-label font-semibold text-on-accent"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  <span>{t('scanner.addItem')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleRestartScan}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-md border border-border bg-surface-2 min-h-touch px-4 text-label font-semibold text-ink"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>{t('scanner.scanAgain')}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 inline-flex items-center justify-center rounded-md border border-border bg-surface min-h-touch px-4 text-label font-medium text-ink"
              >
                {t('scanner.close')}
              </button>
            </div>
          </div>
        )}

        {showLiveView && (
          <div className="relative w-full max-w-md aspect-[4/3] rounded-md overflow-hidden border border-border">
            <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
            <div
              className={`pointer-events-none absolute inset-6 border-2 rounded-md ${
                uiState === 'scanning' ? 'border-success' : 'border-on-ink'
              }`}
            />
          </div>
        )}
      </div>

      <div className="bg-surface text-ink p-4 space-y-3 rounded-t-lg">
        {allowContinuous && (
          <label className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface-2 px-3 min-h-touch cursor-pointer">
            <span className="text-label font-medium text-ink">{t('scanner.scanManyToggle')}</span>
            <input
              type="checkbox"
              checked={scanMany}
              onChange={(e) => setScanMany(e.target.checked)}
              className="h-5 w-5 accent-accent"
            />
          </label>
        )}

        <form onSubmit={handleManualSubmit} className="flex items-end gap-2">
          <div className="flex-1">
            <label htmlFor="manual-barcode" className="block text-label text-ink mb-1">
              {t('scanner.manualLabel')}
            </label>
            <input
              id="manual-barcode"
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink tabular-nums"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover px-4 min-h-touch text-label font-semibold text-on-accent"
          >
            <Keyboard className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('scanner.addCode')}</span>
          </button>
        </form>

        <div className="flex gap-2">
          {showLiveView && torchSupported && (
            <button
              type="button"
              onClick={() => void handleTorchToggle()}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-md border border-border bg-surface-2 min-h-touch px-3 text-label font-medium text-ink"
            >
              <Flashlight className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              <span>{torchOn ? t('scanner.torchOff') : t('scanner.torchOn')}</span>
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleImageUpload(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-md border border-border bg-surface-2 min-h-touch px-3 text-label font-medium text-ink"
          >
            <ImageIcon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('scanner.fromPhoto')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
