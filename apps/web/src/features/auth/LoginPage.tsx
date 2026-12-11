import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, Eye, EyeOff, Fingerprint, KeyRound, Loader2, Store, UserCheck, Zap } from 'lucide-react';
import { isValidEmail, normalizeUsername } from '@tillivo/shared';
import { AuthRepoError, authRepo } from '../../data/repos/authRepo';
import { accountRepo } from '../../data/repos/accountRepo';
import { whatsappRepo } from '../../data/repos/whatsappRepo';
import { getLocalPasskeyDescriptor, isPlatformPasskeySupported } from '../../lib/passkey';
import { useAuth } from './AuthContext';

// Owners sign in with their username or their verified email.
const ownerLoginSchema = z.object({
  username: z
    .string()
    .refine((v) => (v.includes('@') ? isValidEmail(v) : normalizeUsername(v).length >= 3), {
      message: 'short',
    }),
  password: z.string().min(6),
});

const staffLoginSchema = z.object({
  shopCode: z.string().trim().min(2),
  username: z.string().refine((v) => normalizeUsername(v).length >= 2, { message: 'short' }),
  pin: z.string().regex(/^\d{6}$/),
});

type OwnerLoginForm = z.infer<typeof ownerLoginSchema>;
type StaffLoginForm = z.infer<typeof staffLoginSchema>;

export function LoginPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const resetDoneFor = (location.state as { resetDoneFor?: string } | null)?.resetDoneFor;
  const { refreshSession } = useAuth();
  const lastHint = authRepo.getLastSignInHint();
  const [mode, setMode] = useState<'owner' | 'staff'>(lastHint?.mode ?? 'owner');
  const [showPassword, setShowPassword] = useState(false);
  const [localAccounts, setLocalAccounts] = useState<
    Array<{ id: string; username: string; displayName: string; role: string; shopCode: string }>
  >([]);
  const [serverError, setServerError] = useState<{ message: string; detailCode?: string } | null>(
    null,
  );
  const [showDetails, setShowDetails] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recUsername, setRecUsername] = useState('');
  const [recCode, setRecCode] = useState('');
  const [recPassword, setRecPassword] = useState('');
  const [recMessage, setRecMessage] = useState<string | null>(null);
  const [passkeySupported, setPasskeySupported] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const hasPasskeyHint = Boolean(getLocalPasskeyDescriptor());

  useEffect(() => {
    void isPlatformPasskeySupported().then(setPasskeySupported);
  }, []);

  const handlePasskeyLogin = async () => {
    setServerError(null);
    setPasskeyBusy(true);
    try {
      await authRepo.loginWithPasskey();
      await refreshSession();
      navigate('/bill');
    } catch {
      setServerError({ message: t('passkey.loginFailedFallback') });
    } finally {
      setPasskeyBusy(false);
    }
  };

  const ownerForm = useForm<OwnerLoginForm>({
    resolver: zodResolver(ownerLoginSchema),
    defaultValues: {
      username: resetDoneFor ?? (lastHint?.mode === 'owner' ? lastHint.username : ''),
      password: '',
    },
  });

  const staffForm = useForm<StaffLoginForm>({
    resolver: zodResolver(staffLoginSchema),
    defaultValues: {
      shopCode: lastHint?.shopCode ?? '',
      username: lastHint?.mode === 'staff' ? lastHint.username : '',
      pin: '',
    },
  });

  useEffect(() => {
    void authRepo
      .listLocalAccounts()
      .then(setLocalAccounts)
      .catch(() => undefined);
  }, []);

  const handleQuickFill = (acc: { username: string; role: string; shopCode: string }) => {
    setServerError(null);
    if (acc.role === 'owner') {
      setMode('owner');
      ownerForm.setValue('username', acc.username);
      setTimeout(() => document.getElementById('owner-password')?.focus(), 0);
    } else {
      setMode('staff');
      staffForm.setValue('shopCode', acc.shopCode);
      staffForm.setValue('username', acc.username);
      setTimeout(() => document.getElementById('staff-pin')?.focus(), 0);
    }
  };

  const onOwnerSubmit = async (values: OwnerLoginForm) => {
    setServerError(null);
    setShowDetails(false);
    try {
      const username = values.username.includes('@')
        ? await accountRepo.resolveEmailLogin(values.username, values.password)
        : values.username;
      const session = await authRepo.ownerLogin(username, values.password);
      await refreshSession();
      navigate(session.onboardingCompleted ? '/bill' : '/onboarding');
    } catch (err) {
      const key = err instanceof Error ? err.message : 'auth.errors.invalidCredentials';
      const detailCode = err instanceof AuthRepoError ? err.detailCode : undefined;
      setServerError({ message: t(key), detailCode });
    }
  };

  const onStaffSubmit = async (values: StaffLoginForm) => {
    setServerError(null);
    setShowDetails(false);
    try {
      await authRepo.staffLogin(values);
      await refreshSession();
      navigate('/bill');
    } catch (err) {
      const key = err instanceof Error ? err.message : 'auth.errors.invalidPin';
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
        <h1 className="text-title text-ink">{t('auth.logIn')}</h1>

        {passkeySupported && hasPasskeyHint && (
          <button
            type="button"
            disabled={passkeyBusy}
            onClick={() => void handlePasskeyLogin()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 min-h-[52px] px-4 text-body font-semibold text-on-accent"
          >
            <Fingerprint className="h-5 w-5" aria-hidden="true" />
            <span>
              {passkeyBusy ? t('passkey.signingIn') : t('passkey.loginWithPasskey')}
            </span>
          </button>
        )}

        {localAccounts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-caption text-ink-2">
              <Zap className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>Quick fill:</span>
            </span>
            {localAccounts.slice(0, 3).map((acc) => (
              <button
                key={acc.id}
                type="button"
                onClick={() => handleQuickFill(acc)}
                className="inline-flex items-center gap-1.5 rounded-full border border-accent-border bg-accent-soft px-3 py-1 text-caption font-medium text-accent"
              >
                <span>{acc.displayName}</span>
                <span className="opacity-75">@{acc.username}</span>
              </button>
            ))}
          </div>
        )}

        {/* Unified Segmented Control */}
        <div className="grid grid-cols-2 gap-1 rounded-md bg-surface-2 p-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'owner'}
            onClick={() => {
              setMode('owner');
              setServerError(null);
            }}
            className={`inline-flex items-center justify-center gap-2 rounded-sm min-h-[44px] px-3 text-label font-medium transition-colors ${
              mode === 'owner'
                ? 'bg-surface text-ink shadow-sm font-semibold'
                : 'text-ink-2 hover:text-ink'
            }`}
          >
            <Store className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('auth.ownerTab')}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'staff'}
            onClick={() => {
              setMode('staff');
              setServerError(null);
            }}
            className={`inline-flex items-center justify-center gap-2 rounded-sm min-h-[44px] px-3 text-label font-medium transition-colors ${
              mode === 'staff'
                ? 'bg-surface text-ink shadow-sm font-semibold'
                : 'text-ink-2 hover:text-ink'
            }`}
          >
            <KeyRound className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('auth.staffTab')}</span>
          </button>
        </div>

        {resetDoneFor && !serverError && (
          <p
            role="status"
            className="rounded-md bg-success-soft px-3 py-2.5 text-label font-medium text-success"
          >
            {t('auth.forgot.done')}
          </p>
        )}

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

        {mode === 'owner' ? (
          <form onSubmit={ownerForm.handleSubmit(onOwnerSubmit)} className="space-y-3" noValidate>
            <div>
              <label
                htmlFor="owner-username"
                className="block text-label font-medium text-ink mb-1"
              >
                {t('auth.usernameOrEmail')}
              </label>
              <input
                id="owner-username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                placeholder="e.g. ramesh_shop"
                required
                {...ownerForm.register('username', {
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                    // Emails are left as typed; usernames are normalised live.
                    if (e.target.value.includes('@')) return;
                    const cleaned = normalizeUsername(e.target.value);
                    if (cleaned !== e.target.value) {
                      ownerForm.setValue('username', cleaned, { shouldValidate: true });
                    }
                  },
                })}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
              />
              {ownerForm.formState.errors.username && (
                <p className="mt-1 text-caption text-danger">
                  {t('auth.errors.identifierInvalid')}
                </p>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="owner-password" className="block text-label font-medium text-ink">
                  {t('auth.passwordPlain')}
                </label>
                <Link
                  to="/forgot-password"
                  className="-my-3 inline-flex min-h-touch items-center px-1 text-caption font-medium text-accent hover:underline"
                >
                  {t('auth.forgotPassword')}
                </Link>
              </div>
              <div className="relative">
                <input
                  id="owner-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  enterKeyHint="done"
                  required
                  {...ownerForm.register('password')}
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
              {ownerForm.formState.errors.password && (
                <p className="mt-1 text-caption text-danger">{t('auth.errors.passwordShort')}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={ownerForm.formState.isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-[48px] px-4 text-body font-semibold text-on-accent transition-colors disabled:opacity-60"
            >
              {ownerForm.formState.isSubmitting ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <UserCheck className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{t('auth.logIn')}</span>
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setRecoveryOpen((v) => !v);
                  setRecMessage(null);
                }}
                className="text-label font-medium text-ink-2 hover:text-ink min-h-touch"
              >
                {t('auth.recoverWithWhatsApp')}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={staffForm.handleSubmit(onStaffSubmit)} className="space-y-3" noValidate>
            <div>
              <label
                htmlFor="staff-shop-code"
                className="block text-label font-medium text-ink mb-1"
              >
                {t('auth.shopCode')}
              </label>
              <input
                id="staff-shop-code"
                type="text"
                autoCapitalize="characters"
                enterKeyHint="next"
                placeholder="e.g. HAA45"
                required
                {...staffForm.register('shopCode')}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink uppercase font-code"
              />
              {staffForm.formState.errors.shopCode && (
                <p className="mt-1 text-caption text-danger">{t('auth.errors.required')}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="staff-username"
                className="block text-label font-medium text-ink mb-1"
              >
                {t('auth.username')}
              </label>
              <input
                id="staff-username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                required
                {...staffForm.register('username', {
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                    const cleaned = normalizeUsername(e.target.value);
                    if (cleaned !== e.target.value) {
                      staffForm.setValue('username', cleaned, { shouldValidate: true });
                    }
                  },
                })}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
              />
              {staffForm.formState.errors.username && (
                <p className="mt-1 text-caption text-danger">{t('auth.errors.required')}</p>
              )}
            </div>

            <div>
              <label htmlFor="staff-pin" className="block text-label font-medium text-ink mb-1">
                {t('auth.pin')}
              </label>
              <input
                id="staff-pin"
                type="password"
                inputMode="numeric"
                maxLength={6}
                enterKeyHint="done"
                required
                {...staffForm.register('pin')}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink font-code"
              />
              {staffForm.formState.errors.pin && (
                <p className="mt-1 text-caption text-danger">{t('auth.errors.pinFormat')}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={staffForm.formState.isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-[48px] px-4 text-body font-semibold text-on-accent transition-colors disabled:opacity-60"
            >
              {staffForm.formState.isSubmitting ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <KeyRound className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{t('auth.logIn')}</span>
            </button>
          </form>
        )}

        <div className="pt-3 border-t border-border text-center">
          <Link
            to="/signup"
            className="inline-flex items-center justify-center min-h-touch text-label text-accent font-medium"
          >
            {t('auth.createMyShop')}
          </Link>
        </div>
      </div>

      {recoveryOpen && mode === 'owner' && (
        <div className="rounded-lg border border-border bg-surface p-5 space-y-3">
          <h2 className="text-heading text-ink">{t('wa.recoveryTitle')}</h2>
          <p className="text-caption text-ink-2">{t('wa.recoveryHint')}</p>
          {recMessage && (
            <div className="rounded-md bg-surface-2 px-3 py-2 text-caption text-ink">
              {recMessage}
            </div>
          )}
          <input
            type="text"
            placeholder={t('auth.username')}
            value={recUsername}
            onChange={(e) => setRecUsername(normalizeUsername(e.target.value))}
            className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
          />
          <button
            type="button"
            onClick={async () => {
              const lang = (
                ['en', 'hi', 'bn', 'or'].includes(i18n.language) ? i18n.language : 'en'
              ) as 'en' | 'hi' | 'bn' | 'or';
              try {
                const res = await whatsappRepo.requestOwnerRecoveryOtp(recUsername, lang);
                setRecMessage(res.message);
              } catch {
                setRecMessage(t('wa.recoveryGenericSent'));
              }
            }}
            className="inline-flex w-full items-center justify-center rounded-md border border-border bg-surface min-h-touch text-label font-medium text-ink"
          >
            {t('wa.sendRecoveryOtp')}
          </button>
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            placeholder={t('wa.otpInputLabel')}
            value={recCode}
            onChange={(e) => setRecCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink font-code"
          />
          <input
            type="password"
            placeholder={t('wa.newPassword')}
            value={recPassword}
            onChange={(e) => setRecPassword(e.target.value)}
            className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
          />
          <button
            type="button"
            onClick={async () => {
              const res = await whatsappRepo.resetOwnerPasswordWithOtp(
                recUsername,
                recCode,
                recPassword,
              );
              setRecMessage(res.ok ? t('wa.passwordResetDone') : (res.error ?? t('wa.otpInvalid')));
            }}
            className="inline-flex w-full items-center justify-center rounded-md bg-accent hover:bg-accent-hover min-h-touch text-label font-semibold text-on-accent"
          >
            {t('wa.resetPassword')}
          </button>
        </div>
      )}
    </section>
  );
}
