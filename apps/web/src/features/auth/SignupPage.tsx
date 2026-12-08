import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Check, Eye, EyeOff, Store } from 'lucide-react';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@tillivo/shared';
import { authRepo } from '../../data/repos/authRepo';
import { TillivoLogo } from '../../components/TillivoLogo';
import { useAuth } from './AuthContext';

const signupSchema = z.object({
  shopName: z.string().min(2),
  ownerName: z.string().min(2),
  username: z.string().min(3),
  password: z.string().min(8),
});

type SignupForm = z.infer<typeof signupSchema>;

export function SignupPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [recoveryData, setRecoveryData] = useState<{
    shopCode: string;
    codes: string[];
  } | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  const form = useForm<SignupForm>({
    resolver: zodResolver(signupSchema),
    defaultValues: { shopName: '', ownerName: '', username: '', password: '' },
  });

  const currentLang: SupportedLanguage = (SUPPORTED_LANGUAGES as readonly string[]).includes(
    i18n.language,
  )
    ? (i18n.language as SupportedLanguage)
    : 'en';

  const onSubmit = async (values: SignupForm) => {
    setServerError(null);
    try {
      const result = await authRepo.ownerSignUp({
        ...values,
        language: currentLang,
      });
      setRecoveryData({ shopCode: result.shopCode, codes: result.recoveryCodes });
    } catch (err) {
      const key = err instanceof Error ? err.message : 'auth.errors.signupFailed';
      setServerError(t(key));
    }
  };

  if (recoveryData) {
    const handleContinue = async () => {
      await refreshSession();
      navigate('/onboarding');
    };
    return (
      <section className="mx-auto max-w-[560px] space-y-4">
        <div className="rounded-md border border-border bg-surface p-4 space-y-4">
          <h1 className="text-title text-ink">{t('auth.recoveryTitle')}</h1>
          <p className="text-body text-ink-2">{t('auth.recoverySubtitle')}</p>

          <div className="rounded-md border border-border bg-surface-2 p-3">
            <p className="text-caption text-ink-2">{t('auth.recoveryShopCode')}</p>
            <p className="text-heading text-ink tabular-nums">{recoveryData.shopCode}</p>
          </div>

          <ul className="grid grid-cols-2 gap-2" aria-label={t('auth.recoveryTitle')}>
            {recoveryData.codes.map((code) => (
              <li
                key={code}
                className="rounded-sm border border-border bg-surface-2 px-3 py-2 text-center text-label text-ink tabular-nums"
              >
                {code}
              </li>
            ))}
          </ul>

          <label className="flex items-center gap-3 min-h-touch cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="h-5 w-5 accent-accent"
            />
            <span className="text-label text-ink">{t('auth.recoveryConfirm')}</span>
          </label>

          <button
            type="button"
            disabled={!confirmed}
            onClick={() => void handleContinue()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-ink min-h-[56px] px-4 text-body font-semibold text-on-ink disabled:bg-surface-2 disabled:text-ink-3"
          >
            <Check className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('auth.continue')}</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-[560px] space-y-4">
      <div className="rounded-md border border-border bg-surface p-4 space-y-4">
        <div className="flex items-center gap-3">
          <TillivoLogo size={40} decorative />
          <div>
            <h1 className="text-title text-ink">{t('auth.signupTitle')}</h1>
            <p className="text-label text-ink-2">{t('auth.signupSubtitle')}</p>
          </div>
        </div>

        {serverError && (
          <div role="alert" className="rounded-sm bg-danger-soft px-3 py-2 text-label text-danger">
            {serverError}
          </div>
        )}

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3" noValidate>
          <div>
            <label htmlFor="signup-shop-name" className="block text-label text-ink mb-1">
              {t('auth.shopName')}
            </label>
            <input
              id="signup-shop-name"
              type="text"
              {...form.register('shopName')}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
            {form.formState.errors.shopName && (
              <p className="mt-1 text-caption text-danger">{t('auth.errors.required')}</p>
            )}
          </div>

          <div>
            <label htmlFor="signup-owner-name" className="block text-label text-ink mb-1">
              {t('auth.ownerName')}
            </label>
            <input
              id="signup-owner-name"
              type="text"
              {...form.register('ownerName')}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
            {form.formState.errors.ownerName && (
              <p className="mt-1 text-caption text-danger">{t('auth.errors.required')}</p>
            )}
          </div>

          <div>
            <label htmlFor="signup-username" className="block text-label text-ink mb-1">
              {t('auth.username')}
            </label>
            <input
              id="signup-username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              required
              {...form.register('username')}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
            {form.formState.errors.username && (
              <p className="mt-1 text-caption text-danger">{t('auth.errors.usernameShort')}</p>
            )}
          </div>

          <div>
            <label htmlFor="signup-password" className="block text-label text-ink mb-1">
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
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center text-ink-2"
              >
                {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
              </button>
            </div>
            {form.formState.errors.password && (
              <p className="mt-1 text-caption text-danger">{t('auth.errors.passwordShort')}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={form.formState.isSubmitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-ink min-h-[56px] px-4 text-body font-semibold text-on-ink"
          >
            <Store className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('auth.createShop')}</span>
          </button>
        </form>

        <div className="pt-2 border-t border-border text-center">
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
