import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Home, RefreshCw, WifiOff } from 'lucide-react';

export function OfflinePage() {
  const { t } = useTranslation();

  return (
    <section className="mx-auto max-w-[560px] py-4">
      <div className="rounded-md border border-border bg-surface p-6 text-center space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-md bg-warning-soft text-warning">
          <WifiOff className="h-7 w-7" strokeWidth={1.75} aria-hidden="true" />
        </div>
        <h1 className="text-title text-ink">{t('offline.title')}</h1>
        <p className="text-body text-ink-2">{t('offline.description')}</p>

        <div className="flex flex-col gap-3 pt-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-ink px-4 min-h-[56px] text-body font-semibold text-on-ink"
          >
            <RefreshCw className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('offline.retry')}</span>
          </button>

          <Link
            to="/"
            className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 min-h-touch text-body font-medium text-ink"
          >
            <Home className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('offline.goHome')}</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
