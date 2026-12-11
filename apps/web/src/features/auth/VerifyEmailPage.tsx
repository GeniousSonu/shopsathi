import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MailCheck } from 'lucide-react';
import { accountRepo } from '../../data/repos/accountRepo';
import { EmailVerifyPanel } from '../account/EmailVerifyPanel';
import { useAuth } from './AuthContext';

/** Sign-up step 2: confirm the email given at sign-up. Can be skipped and done later in Account. */
export function VerifyEmailPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { session, setProfile } = useAuth();
  const pendingEmail = accountRepo.getPendingEmail();

  const next = () => {
    accountRepo.setPendingEmail(null);
    navigate(session?.onboardingCompleted ? '/bill' : '/onboarding', { replace: true });
  };

  return (
    <section className="mx-auto max-w-[460px] space-y-4">
      <div className="space-y-5 rounded-lg border border-border bg-surface p-5 md:p-6">
        <div className="space-y-2">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
            <MailCheck className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="text-title text-ink">{t('auth.verifyEmailTitle')}</h1>
          <p className="text-label text-ink-2">{t('auth.verifyEmailSubtitle')}</p>
        </div>

        <EmailVerifyPanel
          initialEmail={pendingEmail}
          onVerified={async (profile) => {
            const fresh = profile ?? (await accountRepo.fetchProfile());
            if (fresh) setProfile(fresh);
            next();
          }}
        />

        <div className="border-t border-border pt-3 text-center">
          <button
            type="button"
            onClick={next}
            className="min-h-touch text-label font-medium text-ink-2 hover:text-ink"
          >
            {t('auth.skipForNow')}
          </button>
        </div>
      </div>
    </section>
  );
}
