import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, Check, Copy, Download, Eye, EyeOff, ShieldAlert, Store } from 'lucide-react';
import { BRAND, SUPPORTED_LANGUAGES, type SupportedLanguage } from '@tillivo/shared';
import { authRepo } from '../../data/repos/authRepo';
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
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [copiedShopCode, setCopiedShopCode] = useState(false);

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

    const handleCopyAll = async () => {
      await navigator.clipboard?.writeText(recoveryData.codes.join('\n')).catch(() => undefined);
      setCopiedCodes(true);
      setTimeout(() => setCopiedCodes(false), 2000);
    };

    const handleDownloadTxt = () => {
      const content = [
        `${BRAND.name} — Private Owner Recovery Codes`,
        'Keep these codes private. Do NOT share them with staff.',
        '',
        ...recoveryData.codes,
      ].join('\n');
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${BRAND.slug}-recovery-codes.txt`;
      a.click();
      URL.revokeObjectURL(url);
    };

    const handleCopyShopCode = async () => {
      await navigator.clipboard?.writeText(recoveryData.shopCode).catch(() => undefined);
      setCopiedShopCode(true);
      setTimeout(() => setCopiedShopCode(false), 2000);
    };

    return (
      <section className="mx-auto max-w-[540px] space-y-4">
        {/* Zone A: Secret Owner Recovery Codes */}
        <div className="rounded-lg border border-border bg-surface p-5 space-y-4">
          <div className="space-y-1">
            <h1 className="text-title text-ink">{t('auth.recoveryTitle')}</h1>
            <p className="text-label text-ink-2">{t('auth.recoverySubtitle')}</p>
          </div>

          <div className="flex items-start gap-2.5 rounded-md border border-warning/30 bg-warning-soft p-3 text-caption font-medium text-warning">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>Keep these recovery codes private — never share them with staff.</span>
          </div>

          <ul className="grid grid-cols-2 gap-2" aria-label={t('auth.recoveryTitle')}>
            {recoveryData.codes.map((code) => (
              <li
                key={code}
                className="rounded-md border border-border bg-surface-2 px-3 py-2 text-center text-label font-semibold text-ink font-code"
              >
                {code}
              </li>
            ))}
          </ul>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleCopyAll()}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-3 min-h-touch text-label font-medium text-ink"
            >
              <Copy className="h-4 w-4 text-ink-2" aria-hidden="true" />
              <span>{copiedCodes ? 'Copied' : 'Copy all'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadTxt}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-3 min-h-touch text-label font-medium text-ink"
            >
              <Download className="h-4 w-4 text-ink-2" aria-hidden="true" />
              <span>Download (.txt)</span>
            </button>
          </div>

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
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-[48px] px-4 text-body font-semibold text-on-accent disabled:bg-surface-2 disabled:text-ink-3 transition-colors"
          >
            <Check className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('auth.continue')}</span>
          </button>
        </div>

        {/* Zone B: Shareable Staff Shop Code (Separated from private recovery keys) */}
        <div className="rounded-lg border border-border bg-surface p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-caption font-medium text-ink-2">{t('auth.recoveryShopCode')}</p>
            <p className="text-heading font-semibold text-ink font-code">{recoveryData.shopCode}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyShopCode()}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 min-h-touch text-label font-medium text-ink shrink-0"
          >
            <Copy className="h-4 w-4 text-ink-2" aria-hidden="true" />
            <span>{copiedShopCode ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-[480px] space-y-4">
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
          <h1 className="text-title text-ink">{t('auth.signupTitle')}</h1>
          <p className="text-label text-ink-2">{t('auth.signupSubtitle')}</p>
        </div>

        {serverError && (
          <div role="alert" className="rounded-md bg-danger-soft px-3 py-2.5 text-label text-danger">
            {serverError}
          </div>
        )}

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3" noValidate>
          <div>
            <label htmlFor="signup-shop-name" className="block text-label font-medium text-ink mb-1">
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
            <label htmlFor="signup-owner-name" className="block text-label font-medium text-ink mb-1">
              {t('auth.ownerName')}
            </label>
            <input
              id="signup-owner-name"
              type="text"
              autoComplete="name"
              enterKeyHint="next"
              placeholder="e.g. Ramesh Sharma"
              required
              {...form.register('ownerName')}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
            {form.formState.errors.ownerName && (
              <p className="mt-1 text-caption text-danger">{t('auth.errors.required')}</p>
            )}
          </div>

          <div>
            <label htmlFor="signup-username" className="block text-label font-medium text-ink mb-1">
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
              placeholder="e.g. ramesh_shop"
              required
              {...form.register('username')}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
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
                aria-label={showPassword ? 'Hide password' : 'Show password'}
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
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-[48px] px-4 text-body font-semibold text-on-accent transition-colors disabled:opacity-50"
          >
            <Store className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('auth.createShop')}</span>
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
