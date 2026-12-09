import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, ShieldCheck } from 'lucide-react';
import { dismissPendingRecoveryBanner, getPendingRecoveryBanner } from '../../data/repos/authRepo';

export function RecoveryBannerCard() {
  const { t } = useTranslation();
  const [banner, setBanner] = useState(() => getPendingRecoveryBanner());
  const [copied, setCopied] = useState(false);

  if (!banner || banner.codes.length === 0) return null;

  const firstCode = banner.codes[0]!;

  const handleCopy = async () => {
    await navigator.clipboard?.writeText(banner.codes.join('\n')).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaved = () => {
    dismissPendingRecoveryBanner();
    setBanner(null);
  };

  return (
    <div className="rounded-lg border border-accent-border bg-accent-soft p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-label font-semibold text-accent flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('onboarding.recoveryBannerTitle')}</span>
          </p>
          <p className="text-caption text-ink-2">{t('onboarding.recoveryBannerDesc')}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2">
        <span className="font-code text-label font-semibold text-ink">{firstCode}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded-sm border border-border bg-surface px-3 min-h-touch text-caption font-medium text-ink"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copied ? 'Copied' : 'Copy all'}</span>
          </button>
          <button
            type="button"
            onClick={handleSaved}
            className="inline-flex items-center rounded-sm bg-accent px-3 min-h-touch text-caption font-semibold text-on-accent"
          >
            {t('onboarding.recoveryBannerSaved')}
          </button>
        </div>
      </div>
    </div>
  );
}
