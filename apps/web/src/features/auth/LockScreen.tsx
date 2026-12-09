import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Fingerprint, KeyRound } from 'lucide-react';
import { BRAND } from '@tillivo/shared';
import { TillivoLogo } from '../../components/TillivoLogo';
import { quickUnlockLocal } from '../../lib/passkey';

interface LockScreenProps {
  displayName: string;
  shopName: string;
  onUnlocked: () => void;
  onFallbackPassword: () => Promise<void>;
}

export function LockScreen({
  displayName,
  shopName,
  onUnlocked,
  onFallbackPassword,
}: LockScreenProps) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleUnlock = async () => {
    setBusy(true);
    setError(null);
    try {
      const ok = await quickUnlockLocal();
      if (ok) {
        onUnlocked();
      } else {
        setError(t('passkey.unlockFailed'));
      }
    } catch {
      setError(t('passkey.unlockFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-canvas flex flex-col items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('passkey.lockTitle', { brand: BRAND.name })}
    >
      <div className="w-full max-w-[380px] rounded-lg border border-border bg-surface p-6 text-center space-y-5">
        <div className="flex justify-center">
          <TillivoLogo size={40} />
        </div>

        <div className="space-y-1">
          <h1 className="text-title text-ink">{t('passkey.lockTitle', { brand: BRAND.name })}</h1>
          <p className="text-body font-medium text-ink">{displayName}</p>
          <p className="text-label text-ink-2">{shopName}</p>
        </div>

        {error && (
          <div role="alert" className="rounded-sm bg-danger-soft px-3 py-2 text-label text-danger">
            {error}
          </div>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleUnlock()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 min-h-[52px] px-4 text-body font-semibold text-on-accent"
        >
          <Fingerprint className="h-5 w-5" aria-hidden="true" />
          <span>{busy ? t('passkey.unlocking') : t('passkey.unlockButton')}</span>
        </button>

        <button
          type="button"
          onClick={() => void onFallbackPassword()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-surface min-h-touch px-4 text-label font-medium text-ink"
        >
          <KeyRound className="h-4 w-4 text-ink-2" aria-hidden="true" />
          <span>{t('passkey.usePasswordPin')}</span>
        </button>
      </div>
    </div>
  );
}

