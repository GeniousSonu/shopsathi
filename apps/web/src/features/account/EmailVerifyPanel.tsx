import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mail } from 'lucide-react';
import {
  EMAIL_CODE_LENGTH,
  EMAIL_CODE_RESEND_SECONDS,
  SUPPORTED_LANGUAGES,
  isValidEmail,
  type SupportedLanguage,
} from '@tillivo/shared';
import { ActionButton } from '../../components/ActionButton';
import { OtpInput } from '../../components/OtpInput';
import { useAction } from '../../hooks/useAction';
import { AccountError, accountRepo, type AccountProfile } from '../../data/repos/accountRepo';

/**
 * Two-step email verification: enter email -> enter the 6-digit code we emailed.
 * `onVerified` gets the fresh profile (null if it could not be re-read; caller refetches).
 */
export function EmailVerifyPanel({
  initialEmail = '',
  onVerified,
  onCancel,
}: {
  initialEmail?: string;
  onVerified: (profile: AccountProfile | null) => void;
  onCancel?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang: SupportedLanguage = (SUPPORTED_LANGUAGES as readonly string[]).includes(i18n.language)
    ? (i18n.language as SupportedLanguage)
    : 'en';
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [attemptsLeft, setAttemptsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const sendAction = useAction(async () => {
    if (!isValidEmail(email)) throw new AccountError('account.errors.email_invalid');
    try {
      const res = await accountRepo.sendEmailCode(email, lang);
      if (res.alreadyVerified) {
        onVerified(await accountRepo.fetchProfile());
        return;
      }
      setCooldown(res.cooldownSeconds ?? EMAIL_CODE_RESEND_SECONDS);
    } catch (err) {
      // A code was sent moments ago: let them type it instead of failing.
      if (err instanceof AccountError && err.message === 'account.errors.cooldown') {
        setCooldown(err.retryAfterSeconds ?? EMAIL_CODE_RESEND_SECONDS);
      } else {
        throw err;
      }
    }
    setCode('');
    setAttemptsLeft(null);
    setStep('code');
  });

  const verifyAction = useAction(async (value: string) => {
    try {
      onVerified(await accountRepo.verifyEmailCode(value));
    } catch (err) {
      setCode('');
      if (err instanceof AccountError && err.attemptsLeft !== undefined) {
        setAttemptsLeft(err.attemptsLeft);
      }
      throw err;
    }
  });

  if (step === 'email') {
    return (
      <form
        className="space-y-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void sendAction.run();
        }}
      >
        <div>
          <label htmlFor="verify-email" className="mb-1 block text-label font-medium text-ink">
            {t('account.email.label')}
          </label>
          <div className="relative">
            <Mail
              className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-3"
              aria-hidden="true"
            />
            <input
              id="verify-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder={t('account.email.placeholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-12 w-full rounded-md border border-border bg-surface pl-10 pr-3 text-body text-ink"
            />
          </div>
        </div>
        {sendAction.error && (
          <p role="alert" className="text-caption text-danger">
            {sendAction.error.message}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <ActionButton type="submit" pending={sendAction.pending} disabled={!email.trim()}>
            {t('account.email.sendCode')}
          </ActionButton>
          {onCancel && (
            <ActionButton variant="secondary" onClick={onCancel}>
              {t('common.cancel')}
            </ActionButton>
          )}
        </div>
      </form>
    );
  }

  return (
    <form
      className="space-y-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void verifyAction.run(code);
      }}
    >
      <p className="text-label text-ink-2">
        {t('account.email.codeSentTo', { email: email.trim().toLowerCase() })}{' '}
        <button
          type="button"
          onClick={() => setStep('email')}
          className="font-medium text-accent hover:underline"
        >
          {t('account.email.useDifferent')}
        </button>
      </p>
      <OtpInput
        id="verify-email-code"
        label={t('account.email.enterCode')}
        value={code}
        onChange={(v) => {
          setCode(v);
          if (verifyAction.error) verifyAction.clear();
        }}
        onComplete={(v) => void verifyAction.run(v)}
        disabled={verifyAction.pending}
        invalid={Boolean(verifyAction.error)}
        autoFocus
      />
      {verifyAction.error && (
        <p role="alert" className="text-caption text-danger">
          {verifyAction.error.message}
          {attemptsLeft !== null && attemptsLeft > 0 && (
            <> {t('account.email.attemptsLeft', { count: attemptsLeft })}</>
          )}
        </p>
      )}
      {sendAction.error && (
        <p role="alert" className="text-caption text-danger">
          {sendAction.error.message}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <ActionButton
          type="submit"
          pending={verifyAction.pending}
          disabled={code.length !== EMAIL_CODE_LENGTH}
        >
          {t('account.email.verify')}
        </ActionButton>
        {cooldown > 0 ? (
          <span className="text-caption text-ink-2" aria-live="polite">
            {t('account.email.resendIn', { seconds: cooldown })}
          </span>
        ) : (
          <button
            type="button"
            disabled={sendAction.pending}
            onClick={() => void sendAction.run()}
            className="min-h-touch text-label font-medium text-accent hover:underline disabled:opacity-60"
          >
            {t('account.email.resend')}
          </button>
        )}
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="ml-auto min-h-touch text-label font-medium text-ink-2 hover:text-ink"
          >
            {t('common.cancel')}
          </button>
        )}
      </div>
    </form>
  );
}
