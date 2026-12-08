import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Download, Play, WifiOff } from 'lucide-react';
import { demoRepo } from '../data/repos/demoRepo';
import { useAuth } from '../features/auth/AuthContext';
import { trackEvent } from '../lib/observability';
import { TillivoLogo } from '../components/TillivoLogo';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function HomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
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

  const handleTryDemo = async () => {
    await demoRepo.startDemo();
    trackEvent('demo_started');
    await refreshSession();
    navigate('/bill');
  };

  return (
    <section className="mx-auto max-w-[560px] space-y-4">
      <div className="rounded-md border border-border bg-surface p-4 space-y-3">
        <div className="flex items-center gap-3">
          <TillivoLogo size={44} decorative />
          <h1 className="text-title text-ink">{t('home.welcome')}</h1>
        </div>
        <p className="text-body text-ink-2">{t('home.subtitle')}</p>
        <p className="text-label text-ink-2">{t('home.pwaReady')}</p>

        <div className="pt-2 flex flex-col gap-3">
          <Link
            to="/login"
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-ink px-4 min-h-[56px] text-body font-semibold text-on-ink"
          >
            <span>{t('auth.signIn')}</span>
          </Link>

          <button
            type="button"
            onClick={() => void handleTryDemo()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-accent bg-accent-soft px-4 min-h-touch text-body font-medium text-accent"
          >
            <Play className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('demo.tryDemo')}</span>
          </button>

          {installPrompt && (
            <button
              type="button"
              onClick={() => void handleInstall()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 min-h-touch text-body font-medium text-ink"
            >
              <Download className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('home.installButton')}</span>
            </button>
          )}

          <Link
            to="/offline"
            className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 min-h-touch text-body font-medium text-ink"
          >
            <WifiOff className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('home.viewOfflinePage')}</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
