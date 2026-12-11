import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Share, Smartphone } from 'lucide-react';
import { usePwaInstall } from '../../hooks/usePwaInstall';

/**
 * Always shows a truthful install state, so this card never appears broken or empty:
 * a working Install button where the browser gives us one, the browser's own steps where
 * it does not (iOS Safari, Firefox), a confirmation once installed, and a plain explanation
 * inside an in-app browser that cannot install anything.
 */
export function InstallAppCard() {
  const { t } = useTranslation();
  const { state, platform, install } = usePwaInstall();
  const [dismissedPrompt, setDismissedPrompt] = useState(false);

  const manualStepsKey =
    platform === 'ios'
      ? 'pwa.install.stepsIos'
      : platform === 'android'
        ? 'pwa.install.stepsAndroid'
        : 'pwa.install.stepsDesktop';

  return (
    <div className="rounded-md border border-border bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-heading text-ink flex items-center gap-2">
          <Smartphone className="h-5 w-5 text-accent" strokeWidth={1.75} aria-hidden="true" />
          <span>{t('pwa.install.title')}</span>
        </h2>
        {state === 'installed' && (
          <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-caption font-semibold text-success">
            {t('pwa.install.installedChip')}
          </span>
        )}
      </div>

      {state === 'installed' ? (
        <p className="text-caption text-ink-2">{t('pwa.install.installedBody')}</p>
      ) : (
        <p className="text-caption text-ink-2">{t('pwa.install.body')}</p>
      )}

      {state === 'available' && (
        <>
          <button
            type="button"
            onClick={async () => {
              const outcome = await install();
              // A dismissed prompt cannot be reopened by us, so fall back to the steps
              // instead of leaving a button that now does nothing.
              if (outcome !== 'accepted') setDismissedPrompt(true);
            }}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-touch text-body font-semibold text-on-accent"
          >
            <Smartphone className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('pwa.install.action')}</span>
          </button>
          {dismissedPrompt && (
            <p role="status" className="text-caption text-ink-2">
              {t(manualStepsKey)}
            </p>
          )}
        </>
      )}

      {state === 'manual' && (
        <div className="rounded-md bg-surface-2 p-3 space-y-1">
          <p className="text-label text-ink flex items-center gap-2">
            {platform === 'ios' && (
              <Share className="h-4 w-4 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{t('pwa.install.manualTitle')}</span>
          </p>
          <p className="text-caption text-ink-2">{t(manualStepsKey)}</p>
        </div>
      )}

      {state === 'unsupported' && (
        <div className="rounded-md bg-surface-2 p-3">
          <p className="text-caption text-ink-2">{t('pwa.install.unsupported')}</p>
        </div>
      )}

      {state !== 'installed' && (
        <ul className="space-y-1">
          {['benefitOffline', 'benefitFullScreen', 'benefitFast'].map((key) => (
            <li key={key} className="flex items-start gap-2 text-caption text-ink-2">
              <Check
                className="mt-0.5 h-4 w-4 shrink-0 text-success"
                strokeWidth={2}
                aria-hidden="true"
              />
              <span>{t(`pwa.install.${key}`)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
