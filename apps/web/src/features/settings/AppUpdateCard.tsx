import { useTranslation } from 'react-i18next';
import { RefreshCw, RotateCw } from 'lucide-react';
import { useAppUpdate } from '../../hooks/useAppUpdate';
import { APP_VERSION } from '../../lib/appVersion';

function formatWhen(iso: string | null, locale: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(locale, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Shows what version is running and lets the shopkeeper force a check. Updates normally
 * install on their own, so the primary action only appears when one is deliberately being
 * held back (a sale is in progress).
 */
export function AppUpdateCard() {
  const { t, i18n } = useTranslation();
  const { status, lastCheckedAt, heldForBusy, check, apply } = useAppUpdate();
  const lastChecked = formatWhen(lastCheckedAt, i18n.language);

  const chip =
    status === 'ready'
      ? { text: t('pwa.update.chipReady'), className: 'bg-warning-soft text-warning' }
      : status === 'checking'
        ? { text: t('pwa.update.chipChecking'), className: 'bg-surface-2 text-ink-2' }
        : status === 'unsupported'
          ? null
          : { text: t('pwa.update.chipUpToDate'), className: 'bg-success-soft text-success' };

  return (
    <div className="rounded-md border border-border bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-heading text-ink flex items-center gap-2">
          <RefreshCw className="h-5 w-5 text-accent" strokeWidth={1.75} aria-hidden="true" />
          <span>{t('pwa.update.title')}</span>
        </h2>
        {chip && (
          <span
            className={`rounded-full px-2.5 py-0.5 text-caption font-semibold ${chip.className}`}
          >
            {chip.text}
          </span>
        )}
      </div>

      <p className="text-caption text-ink-2">
        {status === 'unsupported' ? t('pwa.update.bodyUnsupported') : t('pwa.update.bodyAuto')}
      </p>

      {status === 'ready' && (
        <>
          <p role="status" className="text-label text-ink">
            {heldForBusy ? t('pwa.update.heldForSale') : t('pwa.update.readyNow')}
          </p>
          <button
            type="button"
            onClick={() => void apply()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-touch text-body font-semibold text-on-accent"
          >
            <RotateCw className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('pwa.update.applyNow')}</span>
          </button>
        </>
      )}

      {status !== 'unsupported' && status !== 'ready' && (
        <button
          type="button"
          onClick={() => void check()}
          disabled={status === 'checking'}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-surface min-h-touch text-label text-ink disabled:opacity-60"
        >
          <RefreshCw
            className={`h-5 w-5 text-ink-2 ${status === 'checking' ? 'animate-spin' : ''}`}
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{status === 'checking' ? t('pwa.update.checking') : t('pwa.update.checkNow')}</span>
        </button>
      )}

      <dl className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-caption text-ink-2">{t('pwa.update.versionLabel')}</dt>
          <dd className="text-caption font-code text-ink-2">{APP_VERSION}</dd>
        </div>
        {lastChecked && (
          <div className="flex items-center justify-between gap-2">
            <dt className="text-caption text-ink-2">{t('pwa.update.lastCheckedLabel')}</dt>
            <dd className="text-caption text-ink-2">{lastChecked}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
