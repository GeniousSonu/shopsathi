import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Download, Play, ReceiptText, ShieldCheck, Smartphone, WifiOff, X } from 'lucide-react';
import { demoRepo } from '../data/repos/demoRepo';
import { useAuth } from '../features/auth/AuthContext';
import { trackEvent } from '../lib/observability';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function HomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installDismissed, setInstallDismissed] = useState(false);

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
    <section className="mx-auto max-w-[960px] md:grid md:grid-cols-12 md:gap-8 md:items-center">
      {/* Left column: Value prop & offline retail highlights */}
      <div className="md:col-span-6 space-y-4 md:pr-4 mb-6 md:mb-0">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft border border-accent-border px-3 py-1 text-caption font-semibold text-accent">
          <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Offline-first retail POS</span>
        </span>
        <h1 className="text-title md:text-display text-ink">{t('home.welcome')}</h1>
        <p className="text-body text-ink-2">{t('home.subtitle')}</p>
        <ul className="hidden md:block space-y-3 pt-2">
          <li className="flex items-start gap-3 text-label text-ink-2">
            <ReceiptText className="h-5 w-5 text-accent shrink-0 mt-0.5" aria-hidden="true" />
            <span>Fast barcode billing with instant thermal print & WhatsApp receipts</span>
          </li>
          <li className="flex items-start gap-3 text-label text-ink-2">
            <Smartphone className="h-5 w-5 text-accent shrink-0 mt-0.5" aria-hidden="true" />
            <span>Works without internet and syncs automatically when back online</span>
          </li>
          <li className="flex items-start gap-3 text-label text-ink-2">
            <ShieldCheck className="h-5 w-5 text-accent shrink-0 mt-0.5" aria-hidden="true" />
            <span>Track Udhaar credit, loyalty coins, and multi-shop inventory</span>
          </li>
        </ul>
      </div>

      {/* Right column: Focused action sheet */}
      <div className="md:col-span-6">
        <div className="rounded-lg border border-border bg-surface p-5 md:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-heading text-ink">Get started</h2>
            <p className="text-label text-ink-2">
              Set up your shop in under 2 minutes or sign in to an existing counter.
            </p>
          </div>

          <div className="pt-1 flex flex-col gap-3">
            <Link
              to="/signup"
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover px-4 min-h-[48px] text-body font-semibold text-on-accent transition-colors"
            >
              <span>{t('auth.createMyShop')}</span>
            </Link>

            <Link
              to="/login"
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-surface hover:bg-surface-2 px-4 min-h-touch text-body font-medium text-ink transition-colors"
            >
              <span>{t('auth.logIn')}</span>
            </Link>

            <button
              type="button"
              onClick={() => void handleTryDemo()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md px-4 min-h-touch text-label font-medium text-ink-2 hover:text-accent transition-colors"
            >
              <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('demo.tryDemo')}</span>
            </button>
          </div>

          {installPrompt && !installDismissed && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-accent-border bg-accent-soft px-3 py-2.5">
              <button
                type="button"
                onClick={() => void handleInstall()}
                className="inline-flex items-center gap-2 text-label font-medium text-accent min-h-touch"
              >
                <Download className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('home.installButton')}</span>
              </button>
              <button
                type="button"
                onClick={() => setInstallDismissed(true)}
                aria-label="Dismiss install prompt"
                className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-ink-2 hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
