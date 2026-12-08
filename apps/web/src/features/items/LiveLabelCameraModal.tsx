import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Camera,
  Flashlight,
  Image as ImageIcon,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { DominantColorChip, OcrResult } from '@tillivo/shared';
import { acquireCameraStream, releaseCameraStream } from '../../device/camera';
import {
  ocrEngine,
  prepareLabelFrame,
  type PreparedLabelFrame,
} from '../../device/ocrClient';
import type { OcrQualityIssue } from '../../device/ocrQuality';

export interface LabelScanOutput {
  ocrResult: OcrResult;
  dominantColors: DominantColorChip[];
  durationMs: number;
}

interface LiveLabelCameraModalProps {
  open: boolean;
  ocrLang?: string;
  onResult: (output: LabelScanOutput) => void;
  onClose: () => void;
}

export function LiveLabelCameraModal({
  open,
  ocrLang = 'eng',
  onResult,
  onClose,
}: LiveLabelCameraModalProps) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<'permission_denied' | 'unavailable' | null>(null);
  const [prepared, setPrepared] = useState<PreparedLabelFrame | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [qualityIssues, setQualityIssues] = useState<OcrQualityIssue[]>([]);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || prepared) {
      releaseCameraStream('label-camera');
      streamRef.current = null;
      return;
    }

    let cancelled = false;
    setCameraError(null);
    setError(null);

    const start = async () => {
      try {
        const stream = await acquireCameraStream('label-camera', {
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          releaseCameraStream('label-camera');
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
      releaseCameraStream('label-camera');
      streamRef.current = null;
      setTorchOn(false);
    };
  }, [open, prepared]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!open) {
      setPrepared(null);
      setQualityIssues([]);
      setReading(false);
      setProgress(0);
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const runOcr = async (frame: PreparedLabelFrame) => {
    setReading(true);
    setProgress(0.1);
    setError(null);
    ocrEngine.setProgressListener((ev) => {
      setProgress(Math.max(0.15, Math.min(0.95, ev.progress)));
    });
    const t0 = performance.now();
    try {
      const ocrResult = await ocrEngine.recognize(frame.ocrBlob, ocrLang);
      const durationMs = Math.round(performance.now() - t0);
      setProgress(1);
      onResult({
        ocrResult,
        dominantColors: frame.dominantColors,
        durationMs,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'OCR_NOT_READY') {
        setError(t('labelReader.notReadyOffline'));
      } else if (msg === 'OCR_TIMEOUT') {
        setError(t('labelReader.timeout'));
      } else {
        setError(t('labelReader.readFailed'));
      }
    } finally {
      ocrEngine.setProgressListener(null);
      setReading(false);
    }
  };

  const handlePreparedFrame = async (frame: PreparedLabelFrame) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(frame.ocrBlob));
    setPrepared(frame);
    if (!frame.quality.ok) {
      setQualityIssues(frame.quality.issues);
      return;
    }
    setQualityIssues([]);
    await runOcr(frame);
  };

  const handleSnap = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    try {
      const frame = await prepareLabelFrame(video);
      await handlePreparedFrame(frame);
    } catch {
      setError(t('labelReader.readFailed'));
    }
  };

  const handleGalleryFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      const frame = await prepareLabelFrame(bitmap);
      bitmap.close?.();
      await handlePreparedFrame(frame);
    } catch {
      setError(t('labelReader.readFailed'));
    }
  };

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // ignore unsupported torch error
    }
  };

  const handleRetake = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPrepared(null);
    setQualityIssues([]);
    setError(null);
    setProgress(0);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label={t('labelReader.title')}
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div>
          <h2 className="text-base font-semibold">{t('labelReader.title')}</h2>
          <p className="text-xs text-white/70 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            {t('labelReader.onDeviceBadge')}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-lg bg-white/10 hover:bg-white/20"
          aria-label={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="relative flex-1 flex items-center justify-center overflow-hidden bg-neutral-950 p-4">
        {!prepared && !cameraError && (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover rounded-xl"
            />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <div className="w-full max-w-[440px] aspect-[16/9] rounded-2xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] flex items-end justify-center pb-2">
                <span className="text-xs font-medium bg-black/60 px-2.5 py-1 rounded-full">
                  {t('labelReader.alignHint')}
                </span>
              </div>
            </div>
          </>
        )}

        {!prepared && cameraError && (
          <div className="max-w-sm text-center space-y-3 p-6 rounded-2xl bg-white/5 border border-white/10">
            <Camera className="w-10 h-10 mx-auto text-white/60" />
            <p className="text-sm text-white/90">
              {cameraError === 'permission_denied'
                ? t('items.cameraPermissionDenied')
                : t('items.cameraUnavailable')}
            </p>
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="w-full py-2.5 px-4 rounded-xl bg-primary text-white font-medium flex items-center justify-center gap-2"
            >
              <ImageIcon className="w-4 h-4" />
              {t('labelReader.choosePhoto')}
            </button>
          </div>
        )}

        {prepared && previewUrl && (
          <div className="w-full max-w-md space-y-4">
            <img
              src={previewUrl}
              alt={t('labelReader.title')}
              className="w-full max-h-[45vh] object-contain rounded-xl border border-white/15 bg-black"
            />

            {reading && (
              <div className="space-y-2">
                <div className="flex justify-between text-xs text-white/80">
                  <span>{t('labelReader.reading')}</span>
                  <span>{Math.round(progress * 100)}%</span>
                </div>
                <div className="w-full h-2 bg-white/15 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-200"
                    style={{ width: `${Math.round(progress * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {!reading && qualityIssues.length > 0 && !error && (
              <div className="p-3.5 rounded-xl bg-amber-500/20 border border-amber-400/40 space-y-2">
                <div className="flex items-start gap-2 text-sm text-amber-200">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-medium">{t('labelReader.qualityWarningTitle')}</p>
                    <p className="text-xs text-amber-100/90">
                      {qualityIssues.map((q) => t(`labelReader.issue_${q}`)).join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleRetake}
                    className="flex-1 py-2 px-3 rounded-lg bg-white/15 text-xs font-medium flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {t('labelReader.retake')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void runOcr(prepared)}
                    className="flex-1 py-2 px-3 rounded-lg bg-amber-400 text-black text-xs font-semibold"
                  >
                    {t('labelReader.useAnyway')}
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div className="p-3.5 rounded-xl bg-red-500/20 border border-red-400/40 space-y-2 text-sm">
                <p className="text-red-100">{error}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleRetake}
                    className="flex-1 py-2 px-3 rounded-lg bg-white/15 text-xs font-medium"
                  >
                    {t('labelReader.retake')}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 py-2 px-3 rounded-lg bg-white text-black text-xs font-semibold"
                  >
                    {t('labelReader.enterByHand')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        data-testid="label-gallery-input"
        onChange={(e) => {
          void handleGalleryFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {!prepared && (
        <div className="px-4 py-4 bg-black/90 border-t border-white/10 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            className="px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium flex items-center gap-1.5"
          >
            <ImageIcon className="w-4 h-4" />
            {t('labelReader.choosePhoto')}
          </button>

          {!cameraError && (
            <button
              type="button"
              onClick={() => void handleSnap()}
              className="w-14 h-14 rounded-full bg-white text-black flex items-center justify-center shadow-lg active:scale-95"
              aria-label={t('labelReader.capture')}
            >
              <Camera className="w-6 h-6" />
            </button>
          )}

          {torchSupported && !cameraError ? (
            <button
              type="button"
              onClick={() => void handleToggleTorch()}
              className={`px-3 py-2.5 rounded-xl text-xs font-medium flex items-center gap-1.5 ${
                torchOn ? 'bg-amber-400 text-black' : 'bg-white/10 text-white'
              }`}
            >
              <Flashlight className="w-4 h-4" />
              {t('items.flash')}
            </button>
          ) : (
            <div className="w-20" />
          )}
        </div>
      )}
    </div>
  );
}

