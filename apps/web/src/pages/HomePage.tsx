import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Coins, Download, MessageCircle, ScanBarcode, WifiOff, X } from 'lucide-react';
import { promptInstall, useCanInstall } from '../lib/installPrompt';

const FEATURES = [
  { key: 'scan', Icon: ScanBarcode },
  { key: 'whatsapp', Icon: MessageCircle },
  { key: 'offline', Icon: WifiOff },
  { key: 'coins', Icon: Coins },
] as const;

export function HomePage() {
  const { t } = useTranslation();
  const canInstall = useCanInstall();
  const [installDismissed, setInstallDismissed] = useState(false);

  return (
    <section className="mx-auto max-w-[960px] md:grid md:grid-cols-12 md:items-center md:gap-10">
      <div className="mb-6 space-y-3 md:col-span-6 md:mb-0">
        <h1 className="text-title text-ink md:text-display">{t('home.welcome')}</h1>
        <p className="text-body text-ink-2">{t('home.subtitle')}</p>
        <ul className="hidden space-y-4 pt-3 md:block">
          {FEATURES.map(({ key, Icon }) => (
            <li key={key} className="flex items-start gap-3">
              <Icon
                className="mt-0.5 h-5 w-5 shrink-0 text-accent"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div>
                <p className="text-label text-ink">{t(`home.features.${key}.title`)}</p>
                <p className="text-caption text-ink-2">{t(`home.features.${key}.desc`)}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-6 md:col-span-6">
        <div className="space-y-4 rounded-lg border border-border bg-surface p-5 md:p-6">
          <div className="space-y-1">
            <h2 className="text-heading text-ink">{t('home.getStarted')}</h2>
            <p className="text-label text-ink-2">{t('home.getStartedHint')}</p>
          </div>

          <div className="flex flex-col gap-3 pt-1">
            <Link
              to="/signup"
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent px-4 min-h-[48px] text-body font-semibold text-on-accent transition-colors hover:bg-accent-hover"
            >
              {t('auth.createMyShop')}
            </Link>
            <Link
              to="/login"
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 min-h-touch text-body font-medium text-ink transition-colors hover:bg-surface-2"
            >
              {t('auth.logIn')}
            </Link>
          </div>

          {canInstall && !installDismissed && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-accent-border bg-accent-soft px-3 py-2.5">
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="inline-flex items-center gap-2 text-label font-medium text-accent min-h-touch"
              >
                <Download className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('home.installButton')}</span>
              </button>
              <button
                type="button"
                onClick={() => setInstallDismissed(true)}
                aria-label={t('home.dismissInstall')}
                className="inline-flex h-11 w-11 items-center justify-center rounded-sm text-ink-2 hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:hidden">
          {FEATURES.map(({ key, Icon }) => (
            <li
              key={key}
              className="flex items-start gap-3 rounded-md border border-border bg-surface p-3"
            >
              <Icon
                className="mt-0.5 h-5 w-5 shrink-0 text-accent"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div>
                <p className="text-label text-ink">{t(`home.features.${key}.title`)}</p>
                <p className="text-caption text-ink-2">{t(`home.features.${key}.desc`)}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="text-center text-caption text-ink-3 md:text-left">
          {t('home.languagesLine')}
        </p>
      </div>
    </section>
  );
}
