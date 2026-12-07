import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Download, WifiOff } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function HomePage() {
  const { t } = useTranslation();
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  return (
    <section className="mx-auto max-w-md space-y-6 py-4">
      <div className="rounded-lg border border-border bg-surface p-5 shadow-sm space-y-3">
        <h1 className="text-xl font-bold text-text">{t('home.welcome')}</h1>
        <p className="text-sm text-text-muted">{t('home.subtitle')}</p>
        <p className="text-sm text-text-muted">{t('home.pwaReady')}</p>

        <div className="pt-2 flex flex-col gap-3">
          {installPrompt && (
            <button
              type="button"
              onClick={() => void handleInstall()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-3 min-h-touch text-base font-semibold text-primary-foreground"
            >
              <Download className="h-5 w-5" aria-hidden="true" />
              <span>{t('home.installButton')}</span>
            </button>
          )}

          <Link
            to="/offline"
            className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-surface-muted px-4 py-3 min-h-touch text-base font-medium text-text"
          >
            <WifiOff className="h-5 w-5 text-text-muted" aria-hidden="true" />
            <span>{t('home.viewOfflinePage')}</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

