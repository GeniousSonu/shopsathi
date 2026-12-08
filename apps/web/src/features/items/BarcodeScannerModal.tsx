import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Flashlight, Keyboard, X } from 'lucide-react';
import { playScanBeep, startCameraScanner, type ScannerHandle } from '../../device/scanner';

interface BarcodeScannerModalProps {
  open: boolean;
  continuous?: boolean;
  onScan: (code: string) => void;
  onClose: () => void;
}

export function BarcodeScannerModal({
  open,
  continuous = false,
  onScan,
  onClose,
}: BarcodeScannerModalProps) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handleRef = useRef<ScannerHandle | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<'permission_denied' | 'unavailable' | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [flashSuccess, setFlashSuccess] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCameraError(null);
    let cancelled = false;

    const init = async () => {
      if (!videoRef.current) return;
      const handle = await startCameraScanner(
        videoRef.current,
        (code) => {
          const now = Date.now();
          if (lastScanRef.current.code === code && now - lastScanRef.current.at < 1500) {
            return;
          }
          lastScanRef.current = { code, at: now };
          playScanBeep();
          setFlashSuccess(true);
          setTimeout(() => setFlashSuccess(false), 200);
          onScan(code);
          if (!continuous) {
            onClose();
          }
        },
        (errKind) => {
          if (!cancelled) setCameraError(errKind);
        },
      );
      if (cancelled) {
        handle.stop();
      } else {
        handleRef.current = handle;
      }
    };

    void init();
    return () => {
      cancelled = true;
      handleRef.current?.stop();
      handleRef.current = null;
      setTorchOn(false);
    };
  }, [open, continuous, onScan, onClose]);

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    playScanBeep();
    onScan(clean);
    setManualCode('');
    if (!continuous) {
      onClose();
    }
  };

  const handleTorchToggle = async () => {
    const next = !torchOn;
    const ok = await handleRef.current?.setTorch(next);
    if (ok) setTorchOn(next);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ink flex flex-col justify-between text-on-ink"
      role="dialog"
      aria-modal="true"
      aria-label={t('scanner.title')}
    >
      <div className="flex items-center justify-between p-4">
        <span className="text-heading">{t('scanner.title')}</span>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('scanner.close')}
          className="inline-flex items-center justify-center rounded-md border border-border-strong min-h-touch min-w-touch px-3 text-on-accent"
        >
          <X className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <div className="relative flex-1 flex items-center justify-center overflow-hidden px-4">
        {cameraError ? (
          <div className="max-w-sm rounded-md bg-surface p-5 text-ink space-y-2 text-center">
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
          </div>
        ) : (
          <div className="relative w-full max-w-md aspect-[4/3] rounded-md overflow-hidden border border-border">
            <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
            <div
              className={`pointer-events-none absolute inset-6 border-2 rounded-md ${
                flashSuccess ? 'border-success' : 'border-on-ink'
              }`}
            />
          </div>
        )}
      </div>

      <div className="bg-surface text-ink p-4 space-y-3 rounded-t-lg">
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
            className="inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover px-4 min-h-touch text-label font-semibold text-on-accent"
          >
            <Keyboard className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('scanner.addCode')}</span>
          </button>
        </form>

        {!cameraError && (
          <button
            type="button"
            onClick={() => void handleTorchToggle()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 min-h-touch text-label text-ink"
          >
            <Flashlight className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
            <span>{torchOn ? t('scanner.torchOff') : t('scanner.torchOn')}</span>
          </button>
        )}
      </div>
    </div>
  );
}
