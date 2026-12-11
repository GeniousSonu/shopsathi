import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, KeyRound } from 'lucide-react';
import {
  EMAIL_CODE_LENGTH,
  PASSWORD_MIN_LENGTH,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from '@tillivo/shared';
import { ActionButton } from '../../components/ActionButton';
import { OtpInput } from '../../components/OtpInput';
import { PasswordField } from '../../components/PasswordField';
import { useAction } from '../../hooks/useAction';
import { AccountError, accountRepo } from '../../data/repos/accountRepo';

/** Owner password reset by emailed 6-digit code (needs a verified email on the account). */
export function ForgotPasswordPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const lang: SupportedLanguage = (SUPPORTED_LANGUAGES as readonly string[]).includes(i18n.language)
    ? (i18n.language as SupportedLanguage)
    : 'en';
  const [step, setStep] = useState<'identify' | 'reset'>('identify');
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');

  const requestAction = useAction(async () => {
    if (identifier.trim().length < 3) throw new AccountError('auth.errors.required');
    await accountRepo.requestPasswordReset(identifier, lang);
    setStep('reset');
  });

  const resetAction = useAction(async () => {
    if (password.length < PASSWORD_MIN_LENGTH)
      throw new AccountError('account.errors.password_short');
    const username = await accountRepo.resetPassword(identifier, code, password);
    navigate('/login', { replace: true, state: { resetDoneFor: username } });
  });

  return (
    <section className="mx-auto max-w-[460px] space-y-4">
      <Link
        to="/login"
        className="inline-flex min-h-touch items-center gap-1.5 text-label font-medium text-ink-2 hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>{t('auth.forgot.backToLogin')}</span>
      </Link>

      <div className="space-y-5 rounded-lg border border-border bg-surface p-5 md:p-6">
        <div className="space-y-2">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
            <KeyRound className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="text-title text-ink">{t('auth.forgot.title')}</h1>
          <p className="text-label text-ink-2">
            {step === 'identify' ? t('auth.forgot.subtitle') : t('auth.forgot.sentGeneric')}
          </p>
        </div>

        {step === 'identify' ? (
          <form
            className="space-y-4"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void requestAction.run();
            }}
          >
            <div>
              <label
                htmlFor="forgot-identifier"
                className="mb-1 block text-label font-medium text-ink"
              >
                {t('auth.forgot.identifier')}
              </label>
              <input
                id="forgot-identifier"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="h-12 w-full rounded-md border border-border bg-surface px-3 text-body text-ink"
              />
            </div>
            {requestAction.error && (
              <p role="alert" className="text-caption text-danger">
                {requestAction.error.message}
              </p>
            )}
            <ActionButton type="submit" pending={requestAction.pending} className="w-full">
              {t('auth.forgot.sendCode')}
            </ActionButton>
            <p className="text-caption text-ink-2">{t('auth.forgot.noEmailHelp')}</p>
          </form>
        ) : (
          <form
            className="space-y-4"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void resetAction.run();
            }}
          >
            <div className="space-y-1.5">
              <p className="text-label font-medium text-ink">{t('auth.forgot.code')}</p>
              <OtpInput
                id="forgot-code"
                label={t('auth.forgot.code')}
                value={code}
                onChange={(v) => {
                  setCode(v);
                  if (resetAction.error) resetAction.clear();
                }}
                invalid={Boolean(resetAction.error)}
                autoFocus
              />
            </div>
            <PasswordField
              id="forgot-new-password"
              label={t('auth.forgot.newPassword')}
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
              showStrength
            />
            {resetAction.error && (
              <p role="alert" className="text-caption text-danger">
                {resetAction.error.message}
              </p>
            )}
            <ActionButton
              type="submit"
              pending={resetAction.pending}
              disabled={code.length !== EMAIL_CODE_LENGTH || password.length === 0}
              className="w-full"
            >
              {t('auth.forgot.reset')}
            </ActionButton>
            <button
              type="button"
              onClick={() => {
                setStep('identify');
                setCode('');
              }}
              className="min-h-touch w-full text-label font-medium text-ink-2 hover:text-ink"
            >
              {t('auth.forgot.tryAgain')}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
