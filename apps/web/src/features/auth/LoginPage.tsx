import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { KeyRound, Store, UserCheck } from 'lucide-react';
import { authRepo } from '../../data/repos/authRepo';
import { whatsappRepo } from '../../data/repos/whatsappRepo';
import { useAuth } from './AuthContext';

const ownerLoginSchema = z.object({
  username: z.string().min(3),
  password: z.string().min(8),
});

const staffLoginSchema = z.object({
  shopCode: z.string().min(2),
  username: z.string().min(2),
  pin: z.string().regex(/^\d{6}$/),
});

type OwnerLoginForm = z.infer<typeof ownerLoginSchema>;
type StaffLoginForm = z.infer<typeof staffLoginSchema>;

export function LoginPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
  const [mode, setMode] = useState<'owner' | 'staff'>('owner');
  const [serverError, setServerError] = useState<string | null>(null);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recUsername, setRecUsername] = useState('');
  const [recCode, setRecCode] = useState('');
  const [recPassword, setRecPassword] = useState('');
  const [recMessage, setRecMessage] = useState<string | null>(null);

  const ownerForm = useForm<OwnerLoginForm>({
    resolver: zodResolver(ownerLoginSchema),
    defaultValues: { username: '', password: '' },
  });

  const staffForm = useForm<StaffLoginForm>({
    resolver: zodResolver(staffLoginSchema),
    defaultValues: { shopCode: '', username: '', pin: '' },
  });

  const onOwnerSubmit = async (values: OwnerLoginForm) => {
    setServerError(null);
    try {
      const session = await authRepo.ownerLogin(values.username, values.password);
      await refreshSession();
      navigate(session.onboardingCompleted ? '/bill' : '/onboarding');
    } catch (err) {
      const key = err instanceof Error ? err.message : 'auth.errors.invalidCredentials';
      setServerError(t(key));
    }
  };

  const onStaffSubmit = async (values: StaffLoginForm) => {
    setServerError(null);
    try {
      await authRepo.staffLogin(values);
      await refreshSession();
      navigate('/bill');
    } catch (err) {
      const key = err instanceof Error ? err.message : 'auth.errors.invalidPin';
      setServerError(t(key));
    }
  };

  return (
    <section className="mx-auto max-w-[560px] space-y-4">
      <div className="rounded-md border border-border bg-surface p-4 space-y-4">
        <h1 className="text-title text-ink">{t('auth.loginTitle')}</h1>

        <div className="grid grid-cols-2 gap-2" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'owner'}
            onClick={() => {
              setMode('owner');
              setServerError(null);
            }}
            className={`inline-flex items-center justify-center gap-2 rounded-md border min-h-touch px-3 text-label ${
              mode === 'owner'
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-ink-2'
            }`}
          >
            <Store className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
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
            className={`inline-flex items-center justify-center gap-2 rounded-md border min-h-touch px-3 text-label ${
              mode === 'staff'
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-ink-2'
            }`}
          >
            <KeyRound className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('auth.staffTab')}</span>
          </button>
        </div>

        {serverError && (
          <div role="alert" className="rounded-sm bg-danger-soft px-3 py-2 text-label text-danger">
            {serverError}
          </div>
        )}

        {mode === 'owner' ? (
          <form onSubmit={ownerForm.handleSubmit(onOwnerSubmit)} className="space-y-3" noValidate>
            <div>
              <label htmlFor="owner-username" className="block text-label text-ink mb-1">
                {t('auth.username')}
              </label>
              <input
                id="owner-username"
                type="text"
                autoComplete="username"
                {...ownerForm.register('username')}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
              />
              {ownerForm.formState.errors.username && (
                <p className="mt-1 text-caption text-danger">{t('auth.errors.usernameShort')}</p>
              )}
            </div>

            <div>
              <label htmlFor="owner-password" className="block text-label text-ink mb-1">
                {t('auth.password')}
              </label>
              <input
                id="owner-password"
                type="password"
                autoComplete="current-password"
                {...ownerForm.register('password')}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
              />
              {ownerForm.formState.errors.password && (
                <p className="mt-1 text-caption text-danger">{t('auth.errors.passwordShort')}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={ownerForm.formState.isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-ink min-h-[56px] px-4 text-body font-semibold text-on-ink"
            >
              <UserCheck className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('auth.signIn')}</span>
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setRecoveryOpen((v) => !v);
                  setRecMessage(null);
                }}
                className="text-label text-accent min-h-touch"
              >
                {t('wa.forgotPassword')}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={staffForm.handleSubmit(onStaffSubmit)} className="space-y-3" noValidate>
            <div>
              <label htmlFor="staff-shop-code" className="block text-label text-ink mb-1">
                {t('auth.shopCode')}
              </label>
              <input
                id="staff-shop-code"
                type="text"
                autoCapitalize="characters"
                {...staffForm.register('shopCode')}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink uppercase"
              />
              {staffForm.formState.errors.shopCode && (
                <p className="mt-1 text-caption text-danger">{t('auth.errors.required')}</p>
              )}
            </div>

            <div>
              <label htmlFor="staff-username" className="block text-label text-ink mb-1">
                {t('auth.username')}
              </label>
              <input
                id="staff-username"
                type="text"
                autoComplete="username"
                {...staffForm.register('username')}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
              />
              {staffForm.formState.errors.username && (
                <p className="mt-1 text-caption text-danger">{t('auth.errors.required')}</p>
              )}
            </div>

            <div>
              <label htmlFor="staff-pin" className="block text-label text-ink mb-1">
                {t('auth.pin')}
              </label>
              <input
                id="staff-pin"
                type="password"
                inputMode="numeric"
                maxLength={6}
                {...staffForm.register('pin')}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink tabular-nums"
              />
              {staffForm.formState.errors.pin && (
                <p className="mt-1 text-caption text-danger">{t('auth.errors.pinFormat')}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={staffForm.formState.isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-ink min-h-[56px] px-4 text-body font-semibold text-on-ink"
            >
              <KeyRound className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('auth.signIn')}</span>
            </button>
          </form>
        )}

        <div className="pt-2 border-t border-border text-center">
          <Link
            to="/signup"
            className="inline-flex items-center justify-center min-h-touch text-label text-accent font-medium"
          >
            {t('auth.createShop')}
          </Link>
        </div>
      </div>

      {recoveryOpen && mode === 'owner' && (
        <div className="rounded-md border border-border bg-surface p-4 space-y-3">
          <h2 className="text-heading text-ink">{t('wa.recoveryTitle')}</h2>
          <p className="text-caption text-ink-2">{t('wa.recoveryHint')}</p>
          {recMessage && (
            <div className="rounded-sm bg-surface-2 px-3 py-2 text-caption text-ink">
              {recMessage}
            </div>
          )}
          <input
            type="text"
            placeholder={t('auth.username')}
            value={recUsername}
            onChange={(e) => setRecUsername(e.target.value)}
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
            className="inline-flex w-full items-center justify-center rounded-md border border-border bg-surface min-h-touch text-label text-ink"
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
            className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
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
            className="inline-flex w-full items-center justify-center rounded-md bg-ink min-h-touch text-label font-semibold text-on-ink"
          >
            {t('wa.resetPassword')}
          </button>
        </div>
      )}
    </section>
  );
}
