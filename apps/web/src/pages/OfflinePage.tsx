import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Home, RefreshCw, WifiOff } from 'lucide-react';

export function OfflinePage() {
  const { t } = useTranslation();

  return (
    <section className="mx-auto max-w-md py-8">
      <div className="rounded-lg border border-border bg-surface p-6 text-center space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-surface-muted text-warning">
          <WifiOff className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-text">{t('offline.title')}</h1>
        <p className="text-sm text-text-muted">{t('offline.description')}</p>

        <div className="flex flex-col gap-3 pt-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-3 min-h-touch text-base font-semibold text-primary-foreground"
          >
            <RefreshCw className="h-5 w-5" aria-hidden="true" />
            <span>{t('offline.retry')}</span>
          </button>

          <Link
            to="/"
            className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 py-3 min-h-touch text-base font-medium text-text"
          >
            <Home className="h-5 w-5" aria-hidden="true" />
            <span>{t('offline.goHome')}</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

