import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Fingerprint } from 'lucide-react';
import {
  dismissPasskeyPrompt,
  isPlatformPasskeySupported,
  registerPasskey,
  shouldShowPasskeyPrompt,
} from '../../lib/passkey';
import { useAuth } from './AuthContext';

export function PasskeyPromptCard() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!session || !shouldShowPasskeyPrompt()) {
      setVisible(false);
      return;
    }
    void isPlatformPasskeySupported().then((ok) => {
      if (ok && shouldShowPasskeyPrompt()) setVisible(true);
    });
  }, [session]);

  if (!visible || !session) return null;

  return (
    <div className="rounded-md border border-accent-border bg-accent-soft p-3.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <Fingerprint className="h-5 w-5 text-accent shrink-0" aria-hidden="true" />
        <p className="text-label font-medium text-ink">{t('passkey.promptTitle')}</p>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            dismissPasskeyPrompt();
            setVisible(false);
          }}
          className="rounded-md border border-border bg-surface px-3 min-h-touch text-caption font-medium text-ink"
        >
          {t('passkey.notNow')}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await registerPasskey({
                userId: session.userId,
                orgId: session.orgId,
                displayName: session.displayName,
              });
              setVisible(false);
            } catch {
              setBusy(false);
            }
          }}
          className="rounded-md bg-accent px-3 min-h-touch text-caption font-semibold text-on-accent"
        >
          {t('passkey.enableButton')}
        </button>
      </div>
    </div>
  );
}

