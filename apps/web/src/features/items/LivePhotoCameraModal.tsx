import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  Check,
  Flashlight,
  Image as ImageIcon,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import { acquireCameraStream, releaseCameraStream } from '../../device/camera';
import { processProductImage, type ProcessedProductImage } from '../../device/imageProcessor';

interface LivePhotoCameraModalProps {
  open: boolean;
  onCapture: (processed: ProcessedProductImage) => Promise<void> | void;
  onClose: () => void;
}

export function LivePhotoCameraModal({ open, onCapture, onClose }: LivePhotoCameraModalProps) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<'permission_denied' | 'unavailable' | null>(null);
  const [flash, setFlash] = useState(false);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || capturedBlob) {
      releaseCameraStream('photo-camera');
      streamRef.current = null;
      return;
    }

    let cancelled = false;
    setCameraError(null);
    setError(null);

    const start = async () => {
      try {
        const stream = await acquireCameraStream('photo-camera', {
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 1280 },
          },
          audio: false,
        });
        if (cancelled) {
          releaseCameraStream('photo-camera');
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        const track = stream.getVideoTracks()[0];
        const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean };
        setTorchSupported(Boolean(caps.torch));
        setTorchOn(false);
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError('permission_denied');
        } else {
          setCameraError('unavailable');
        }
      }
    };

    void start();

    return () => {
      cancelled = true;
      releaseCameraStream('photo-camera');
      streamRef.current = null;
      setTorchOn(false);
    };
  }, [open, facingMode, capturedBlob]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!open) return null;

  const setPreviewBlob = (blob: Blob) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setCapturedBlob(blob);
    setPreviewUrl(URL.createObjectURL(blob));
    setError(null);
  };

  const handleSnap = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return;
    setFlash(true);
    setTimeout(() => setFlash(false), 120);

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92),
    );
    if (blob) {
      setPreviewBlob(blob);
    }
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPreviewBlob(file);
  };

  const handleRetake = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setCapturedBlob(null);
    setError(null);
  };

  const handleUsePhoto = async () => {
    if (!capturedBlob || processing) return;
    setProcessing(true);
    setError(null);
    try {
      const processed = await processProductImage(capturedBlob);
      await onCapture(processed);
      handleRetake();
      onClose();
    } catch {
      setError(t('items.errors.imageFailed'));
    } finally {
      setProcessing(false);
    }
  };

  const handleTorchToggle = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ink flex flex-col justify-between text-on-ink"
      role="dialog"
      aria-modal="true"
      aria-label={t('items.addPhoto')}
    >
      <div className="flex items-center justify-between p-4 z-10">
        <span className="text-heading">{t('items.addPhoto')}</span>
        <div className="flex items-center gap-2">
          {!capturedBlob && !cameraError && torchSupported && (
            <button
              type="button"
              onClick={() => void handleTorchToggle()}
              aria-label={t('scanner.torch')}
              className="rounded-md bg-ink-2/40 p-2.5 min-h-touch min-w-touch flex items-center justify-center"
            >
              <Flashlight className={`h-5 w-5 ${torchOn ? 'text-warning' : ''}`} />
            </button>
          )}
          {!capturedBlob && !cameraError && (
            <button
              type="button"
              onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
              aria-label={t('items.switchCamera')}
              className="rounded-md bg-ink-2/40 p-2.5 min-h-touch min-w-touch flex items-center justify-center"
            >
              <RefreshCw className="h-5 w-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              handleRetake();
              onClose();
            }}
            aria-label={t('common.close')}
            className="rounded-md bg-ink-2/40 p-2.5 min-h-touch min-w-touch flex items-center justify-center"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 flex items-center justify-center overflow-hidden">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt={t('items.addPhoto')}
            className="max-h-full max-w-full object-contain"
          />
        ) : cameraError ? (
          <div className="p-6 max-w-sm text-center space-y-4">
            <p className="text-body">
              {cameraError === 'permission_denied'
                ? t('scanner.permissionDenied')
                : t('scanner.cameraUnavailable')}
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => nativeCameraInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-accent px-4 min-h-touch text-body font-semibold text-on-accent"
              >
                <Camera className="h-5 w-5" aria-hidden="true" />
                <span>{t('items.takePhoto')}</span>
              </button>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 min-h-touch text-body font-medium text-ink"
              >
                <ImageIcon className="h-5 w-5" aria-hidden="true" />
                <span>{t('items.chooseFromGallery')}</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="w-full h-full object-cover"
            />
            <div
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
              aria-hidden="true"
            >
              <div className="w-64 h-64 sm:w-80 sm:h-80 rounded-lg border-2 border-on-ink shadow-[0_0_0_9999px_rgba(0,0,0,0.52)]" />
            </div>
          </>
        )}
        {flash && <div className="pointer-events-none absolute inset-0 bg-white/70" />}
      </div>

      {error && (
        <div
          role="alert"
          className="mx-4 mb-2 rounded-sm bg-danger px-3 py-2 text-label text-on-accent text-center"
        >
          {error}
        </div>
      )}

      <div className="p-4 bg-ink z-10">
        {previewUrl ? (
          <div className="flex gap-3 max-w-md mx-auto">
            <button
              type="button"
              disabled={processing}
              onClick={handleRetake}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-md border border-border bg-surface min-h-[56px] px-4 text-body font-medium text-ink"
            >
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
              <span>{t('items.retakePhoto')}</span>
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => void handleUsePhoto()}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-[56px] px-4 text-body font-semibold text-on-accent disabled:opacity-60"
            >
              <Check className="h-5 w-5" aria-hidden="true" />
              <span>{t('items.usePhoto')}</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between max-w-md mx-auto gap-4">
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md bg-ink-2/40 px-3 min-h-touch text-label"
            >
              <ImageIcon className="h-5 w-5" aria-hidden="true" />
              <span>{t('items.gallery')}</span>
            </button>

            {!cameraError && (
              <button
                type="button"
                onClick={() => void handleSnap()}
                aria-label={t('items.takePhoto')}
                className="h-16 w-16 rounded-full bg-surface border-4 border-accent flex items-center justify-center text-ink"
              >
                <Camera className="h-7 w-7" aria-hidden="true" />
              </button>
            )}

            <div className="w-20" />
          </div>
        )}
      </div>

      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFilePicked}
        className="sr-only"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFilePicked}
        className="sr-only"
      />
    </div>
  );
}
