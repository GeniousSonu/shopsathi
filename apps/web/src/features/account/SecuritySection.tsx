import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Fingerprint, KeyRound, MonitorSmartphone, Trash2 } from 'lucide-react';
import { PASSWORD_MIN_LENGTH } from '@tillivo/shared';
import { ActionButton } from '../../components/ActionButton';
import { PasswordField } from '../../components/PasswordField';
import { useAction } from '../../hooks/useAction';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import {
  getLocalPasskeyDescriptor,
  getLockTimeoutMinutes,
  isPlatformPasskeySupported,
  listServerPasskeys,
  registerPasskey,
  revokePasskey,
  setLockTimeoutMinutes,
  type LockTimeoutMinutes,
} from '../../lib/passkey';
import { AccountError, accountRepo } from '../../data/repos/accountRepo';
import { useAuth } from '../auth/AuthContext';
import { AccountCard } from './AccountCard';

type ServerPasskey = Awaited<ReturnType<typeof listServerPasskeys>>[number];

export function SecuritySection() {
  const { session } = useAuth();
  if (!session) return null;
  return (
    <div className="space-y-4">
      {session.role === 'owner' ? <PasswordCard /> : <StaffPinNote />}
      <QuickLoginCard />
    </div>
  );
}

function StaffPinNote() {
  const { t } = useTranslation();
  return (
    <AccountCard title={t('account.security.pinTitle')}>
      <p className="flex items-start gap-2 text-label text-ink-2">
        <KeyRound className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        {t('account.security.staffPinNote')}
      </p>
    </AccountCard>
  );
}

function PasswordCard() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const isOnline = useOnlineStatus();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [signOutOthers, setSignOutOthers] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const mismatch = confirm.length > 0 && confirm !== next;

  const changeAction = useAction(async () => {
    if (!session) return;
    setNotice(null);
    if (next.length < PASSWORD_MIN_LENGTH) throw new AccountError('account.errors.password_short');
    if (next !== confirm) throw new AccountError('account.security.mismatch');
    const signedOut = await accountRepo.changePassword({
      session,
      currentPassword: current,
      newPassword: next,
      signOutOthers,
    });
    setCurrent('');
    setNext('');
    setConfirm('');
    setNotice(
      signedOut > 0
        ? t('account.security.changedSignedOut', { count: signedOut })
        : t('account.security.changed'),
    );
  });

  return (
    <AccountCard
      title={t('account.security.passwordTitle')}
      subtitle={t('account.security.passwordSubtitle')}
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void changeAction.run();
        }}
      >
        {/* Hidden username helps password managers update the right entry */}
        <input
          type="text"
          autoComplete="username"
          value={session?.username ?? ''}
          readOnly
          hidden
        />
        <PasswordField
          id="current-password"
          label={t('account.security.currentPassword')}
          value={current}
          onChange={setCurrent}
          autoComplete="current-password"
        />
        <div className="grid gap-4 md:grid-cols-2">
          <PasswordField
            id="new-password"
            label={t('account.security.newPassword')}
            value={next}
            onChange={setNext}
            autoComplete="new-password"
            showStrength
          />
          <PasswordField
            id="confirm-password"
            label={t('account.security.confirmPassword')}
            value={confirm}
            onChange={setConfirm}
            autoComplete="new-password"
            error={mismatch ? t('account.security.mismatch') : null}
          />
        </div>
        <label className="flex min-h-touch cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={signOutOthers}
            onChange={(e) => setSignOutOthers(e.target.checked)}
            className="h-5 w-5 accent-accent"
          />
          <span className="text-label text-ink">{t('account.security.signOutOthers')}</span>
        </label>
        {changeAction.error && (
          <p role="alert" className="text-caption text-danger">
            {changeAction.error.message}
          </p>
        )}
        {notice && (
          <p role="status" className="text-caption font-medium text-success">
            {notice}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <ActionButton
            type="submit"
            pending={changeAction.pending}
            disabled={!isOnline || !current || !next || mismatch}
            disabledReason={!isOnline ? t('account.errors.offline') : null}
          >
            {t('account.security.change')}
          </ActionButton>
          <Link
            to="/account/devices"
            className="inline-flex min-h-touch items-center gap-1.5 text-label font-medium text-accent hover:underline"
          >
            <MonitorSmartphone className="h-4 w-4" aria-hidden="true" />
            {t('account.security.manageDevices')}
          </Link>
        </div>
      </form>
    </AccountCard>
  );
}

function QuickLoginCard() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const [supported, setSupported] = useState<boolean | null>(null);
  const [passkeys, setPasskeys] = useState<ServerPasskey[]>([]);
  const [localId, setLocalId] = useState<string | null>(
    () => getLocalPasskeyDescriptor()?.credentialId ?? null,
  );
  const [lockTimeout, setLockTimeout] = useState<LockTimeoutMinutes>(() => getLockTimeoutMinutes());

  useEffect(() => {
    void isPlatformPasskeySupported().then(setSupported);
    void listServerPasskeys().then(setPasskeys);
  }, []);

  const enableAction = useAction(
    async () => {
      if (!session) return;
      const desc = await registerPasskey({
        userId: session.userId,
        orgId: session.orgId,
        displayName: session.displayName,
      });
      setLocalId(desc.credentialId);
      setLockTimeout(getLockTimeoutMinutes());
      setPasskeys(await listServerPasskeys());
    },
    { fallbackErrorKey: 'passkey.setupFailed', successMessageKey: 'passkey.enabledNotice' },
  );

  const removeAction = useAction(async (credentialId: string) => {
    await revokePasskey(credentialId);
    setPasskeys((prev) => prev.filter((p) => p.credential_id !== credentialId));
    if (localId === credentialId) setLocalId(null);
  });

  if (supported === false) return null;

  return (
    <AccountCard
      title={t('passkey.quickLoginTitle')}
      subtitle={t('account.security.quickLoginSubtitle')}
      action={
        !localId && supported ? (
          <ActionButton pending={enableAction.pending} onClick={() => void enableAction.run()}>
            <Fingerprint className="h-4 w-4" aria-hidden="true" />
            {t('passkey.enableButton')}
          </ActionButton>
        ) : undefined
      }
    >
      {enableAction.error && (
        <p role="alert" className="text-caption text-danger">
          {enableAction.error.message}
        </p>
      )}
      {enableAction.successMessage && (
        <p role="status" className="text-caption font-medium text-success">
          {enableAction.successMessage}
        </p>
      )}

      {passkeys.length === 0 ? (
        <p className="text-label text-ink-2">{t('account.security.noPasskeys')}</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {passkeys.map((pk) => (
            <li key={pk.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-3">
                <Fingerprint className="h-5 w-5 shrink-0 text-ink-2" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-label font-medium text-ink">
                    {pk.device_label}
                    {pk.credential_id === localId && (
                      <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-caption font-semibold text-accent">
                        {t('account.devices.thisDevice')}
                      </span>
                    )}
                  </p>
                  <p className="text-caption text-ink-2">
                    {t('account.security.addedOn', {
                      date: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(
                        new Date(pk.created_at),
                      ),
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={removeAction.pending}
                onClick={() => void removeAction.run(pk.credential_id)}
                aria-label={`${t('passkey.remove')}: ${pk.device_label}`}
                className="inline-flex min-h-touch min-w-touch items-center justify-center rounded-md text-danger hover:bg-danger-soft disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {removeAction.error && (
        <p role="alert" className="text-caption text-danger">
          {removeAction.error.message}
        </p>
      )}

      {localId && (
        <label className="flex min-h-touch items-center justify-between gap-3">
          <span className="text-label text-ink">{t('passkey.lockAfterLabel')}</span>
          <select
            value={lockTimeout}
            onChange={(e) => {
              const val = Number(e.target.value) as LockTimeoutMinutes;
              setLockTimeout(val);
              setLockTimeoutMinutes(val);
            }}
            className="h-10 cursor-pointer rounded-md border border-border bg-surface px-2.5 text-label text-ink"
          >
            <option value={0}>{t('passkey.lockNever')}</option>
            <option value={1}>{t('passkey.lock1m')}</option>
            <option value={5}>{t('passkey.lock5m')}</option>
            <option value={15}>{t('passkey.lock15m')}</option>
          </select>
        </label>
      )}
    </AccountCard>
  );
}
