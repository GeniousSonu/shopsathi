import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, Mail, Store } from 'lucide-react';
import {
  SUPPORTED_LANGUAGES,
  generateUuidV7,
  isValidEmail,
  isValidUsername,
  normalizeEmail,
  normalizeUsername,
  type SupportedLanguage,
} from '@tillivo/shared';
import { AuthRepoError, authRepo } from '../../data/repos/authRepo';
import { accountRepo } from '../../data/repos/accountRepo';
import { useAuth } from './AuthContext';

const signupSchema = z.object({
  shopName: z.string().trim().min(2),
  ownerName: z.string().trim().min(1).max(60),
  email: z.string().refine((val) => isValidEmail(val), { message: 'invalid_email' }),
  username: z.string().refine((val) => isValidUsername(val), { message: 'invalid_username' }),
  password: z.string().min(6),
});

type SignupForm = z.infer<typeof signupSchema>;

export function SignupPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
  const [serverError, setServerError] = useState<{ message: string; detailCode?: string } | null>(
    null,
  );
  const [showDetails, setShowDetails] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<SignupForm>({
    resolver: zodResolver(signupSchema),
    defaultValues: { shopName: '', ownerName: '', email: '', username: '', password: '' },
  });

  const watchedUsername = form.watch('username');
  const usernameOk = isValidUsername(watchedUsername);

  const currentLang: SupportedLanguage = (SUPPORTED_LANGUAGES as readonly string[]).includes(
    i18n.language,
  )
    ? (i18n.language as SupportedLanguage)
    : 'en';

  const onSubmit = async (values: SignupForm) => {
    setServerError(null);
    setShowDetails(false);
    try {
      let idempotencyKey = '';
      try {
        idempotencyKey = sessionStorage.getItem('tillivo:signup_idem_key') || '';
        if (!idempotencyKey) {
          idempotencyKey = generateUuidV7();
          sessionStorage.setItem('tillivo:signup_idem_key', idempotencyKey);
        }
      } catch {
        idempotencyKey = generateUuidV7();
      }

      // Read by App's redirect: after sign-up the owner lands on the verify-email step.
      accountRepo.setPendingEmail(normalizeEmail(values.email));
      await authRepo.ownerSignUp({
        shopName: values.shopName.trim(),
        ownerName: values.ownerName.trim(),
        username: normalizeUsername(values.username),
        password: values.password,
        language: currentLang,
        idempotencyKey,
      });
      try {
        sessionStorage.removeItem('tillivo:signup_idem_key');
      } catch {
        setShowDetails(false);
      }
      await refreshSession();
      navigate('/verify-email', { replace: true });
    } catch (err) {
      accountRepo.setPendingEmail(null);
      const key = err instanceof Error ? err.message : 'auth.errors.signupFailed';
      const detailCode = err instanceof AuthRepoError ? err.detailCode : undefined;
      setServerError({ message: t(key), detailCode });
    }
  };

  return (
    <section className="mx-auto max-w-[460px] space-y-4">
      <div>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-label font-medium text-ink-2 hover:text-ink min-h-touch"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t('onboarding.back')}</span>
        </Link>
      </div>

      <div className="rounded-lg border border-border bg-surface p-5 md:p-6 space-y-4">
        <div>
          <h1 className="text-title text-ink">{t('auth.createMyShop')}</h1>
          <p className="text-label text-ink-2">{t('auth.signupSubtitle')}</p>
        </div>

        {serverError && (
          <div
            role="alert"
            className="rounded-md bg-danger-soft px-3 py-2.5 text-label text-danger space-y-1"
          >
            <p>{serverError.message}</p>
            {serverError.detailCode && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowDetails((v) => !v)}
                  className="text-caption underline font-medium"
                >
                  {t('auth.details')}
                </button>
                {showDetails && (
                  <p className="mt-1 font-code text-caption">{serverError.detailCode}</p>
                )}
              </div>
            )}
          </div>
        )}

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3.5" noValidate>
          <div>
            <label
              htmlFor="signup-shop-name"
              className="block text-label font-medium text-ink mb-1"
            >
              {t('auth.shopName')}
            </label>
            <input
              id="signup-shop-name"
              type="text"
              enterKeyHint="next"
              placeholder="e.g. Sharma Footwear"
              required
              {...form.register('shopName')}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
            {form.formState.errors.shopName && (
              <p className="mt-1 text-caption text-danger">{t('auth.errors.required')}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="signup-owner-name"
              className="block text-label font-medium text-ink mb-1"
            >
              {t('auth.ownerName')}
            </label>
            <input
              id="signup-owner-name"
              type="text"
              autoComplete="name"
              enterKeyHint="next"
              maxLength={60}
              required
              {...form.register('ownerName')}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
            {form.formState.errors.ownerName && (
              <p className="mt-1 text-caption text-danger">{t('auth.errors.required')}</p>
            )}
          </div>

          <div>
            <label htmlFor="signup-email" className="block text-label font-medium text-ink mb-1">
              {t('auth.emailLabel')}
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-3"
                aria-hidden="true"
              />
              <input
                id="signup-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="next"
                placeholder={t('account.email.placeholder')}
                required
                {...form.register('email')}
                className="w-full h-12 rounded-md border border-border bg-surface pl-10 pr-3 text-body text-ink"
              />
            </div>
            <p className="mt-1 text-caption text-ink-2">{t('auth.emailHint')}</p>
            {form.formState.errors.email && (
              <p className="mt-1 text-caption text-danger">{t('account.errors.email_invalid')}</p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="signup-username" className="block text-label font-medium text-ink">
                {t('auth.username')}
              </label>
              {watchedUsername.length > 0 && usernameOk && (
                <span className="inline-flex items-center gap-1 text-caption text-success font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>OK</span>
                </span>
              )}
            </div>
            <input
              id="signup-username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              placeholder="e.g. ramesh_shop"
              required
              {...form.register('username', {
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                  const cleaned = normalizeUsername(e.target.value);
                  if (cleaned !== e.target.value) {
                    form.setValue('username', cleaned, { shouldValidate: true });
                  }
                },
              })}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
            <p className="mt-1 text-caption text-ink-2">{t('auth.usernameHint')}</p>
            {form.formState.errors.username && (
              <p className="mt-1 text-caption text-danger">{t('auth.errors.usernameShort')}</p>
            )}
          </div>

          <div>
            <label htmlFor="signup-password" className="block text-label font-medium text-ink mb-1">
              {t('auth.password')}
            </label>
            <div className="relative">
              <input
                id="signup-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                enterKeyHint="done"
                required
                {...form.register('password')}
                className="w-full h-12 rounded-md border border-border bg-surface pl-3 pr-12 text-body text-ink"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={
                  showPassword
                    ? t('account.security.hidePassword')
                    : t('account.security.showPassword')
                }
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center text-ink-2"
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Eye className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </div>
            {form.formState.errors.password && (
              <p className="mt-1 text-caption text-danger">{t('auth.errors.passwordShort')}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={form.formState.isSubmitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-[48px] px-4 text-body font-semibold text-on-accent transition-colors disabled:opacity-60"
          >
            {form.formState.isSubmitting ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <Store className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{t('auth.createMyShop')}</span>
          </button>
        </form>

        <div className="pt-3 border-t border-border text-center">
          <Link
            to="/login"
            className="inline-flex items-center justify-center min-h-touch text-label text-accent font-medium"
          >
            {t('auth.alreadyHaveShop')}
          </Link>
        </div>
      </div>
    </section>
  );
}
