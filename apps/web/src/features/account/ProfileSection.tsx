import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, Camera, CircleAlert, Mail, Trash2, WifiOff } from 'lucide-react';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@tillivo/shared';
import { ActionButton } from '../../components/ActionButton';
import { Avatar } from '../../components/Avatar';
import { compressAvatar } from '../../device/imageCompress';
import { useAction } from '../../hooks/useAction';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { setAppLanguage } from '../../i18n';
import { AccountError, accountRepo, type AccountProfile } from '../../data/repos/accountRepo';
import { preferencesRepo } from '../../data/repos/preferencesRepo';
import { useAuth } from '../auth/AuthContext';
import { AccountCard } from './AccountCard';
import { EmailVerifyPanel } from './EmailVerifyPanel';

const INPUT_CLS = 'h-12 w-full rounded-md border border-border bg-surface px-3 text-body text-ink';

export function ProfileSection() {
  const { t, i18n } = useTranslation();
  const { session, profile, setProfile } = useAuth();
  const isOnline = useOnlineStatus();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [editingEmail, setEditingEmail] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Load form from the profile (or the local session when the profile isn't available yet).
  useEffect(() => {
    setName(profile?.displayName ?? session?.displayName ?? '');
    setPhone(profile?.phone ?? '');
    setLanguage(
      profile?.language ??
        ((SUPPORTED_LANGUAGES as readonly string[]).includes(i18n.language)
          ? (i18n.language as SupportedLanguage)
          : 'en'),
    );
  }, [profile, session?.displayName, i18n.language]);

  // Local session/name cache is synced inside accountRepo; the UI reads the profile from context.
  const applyProfile = (next: AccountProfile) => setProfile(next);

  const dirty =
    name.trim() !== (profile?.displayName ?? session?.displayName ?? '') ||
    phone.trim() !== (profile?.phone ?? '') ||
    language !== (profile?.language ?? language);

  const saveAction = useAction(async () => {
    setNotice(null);
    if (name.trim().length < 1) throw new AccountError('account.errors.name_invalid');
    const next = await accountRepo.updateProfile({
      displayName: name.trim(),
      phone: phone.trim(),
      language,
    });
    if (language !== i18n.language) {
      await setAppLanguage(language);
      await preferencesRepo.set('language', language);
    }
    applyProfile(next);
    setNotice(t('account.profile.saved'));
  });

  const photoAction = useAction(async (file: File | null) => {
    setNotice(null);
    const next = file
      ? await accountRepo.updateProfile({
          avatarUrl: await compressAvatar(file).catch(() => {
            throw new AccountError('account.errors.avatar_invalid');
          }),
        })
      : await accountRepo.updateProfile({ clearAvatar: true });
    applyProfile(next);
  });

  if (!session) return null;
  const isOwner = session.role === 'owner';
  const displayName = name || session.displayName;

  return (
    <div className="space-y-4">
      {!isOnline && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-md border border-border bg-surface-2 px-3 py-2.5 text-label text-ink-2"
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t('account.profile.offlineNote')}
        </p>
      )}

      <AccountCard title={t('account.profile.title')} subtitle={t('account.profile.subtitle')}>
        <div className="flex items-center gap-4">
          <Avatar name={displayName} src={profile?.avatarUrl} size="xl" />
          <div className="space-y-2">
            <p className="text-label font-medium text-ink">{t('account.profile.photo')}</p>
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  e.target.value = '';
                  if (file) void photoAction.run(file);
                }}
              />
              <ActionButton
                variant="secondary"
                pending={photoAction.pending}
                disabled={!isOnline}
                onClick={() => fileRef.current?.click()}
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                {profile?.avatarUrl
                  ? t('account.profile.changePhoto')
                  : t('account.profile.uploadPhoto')}
              </ActionButton>
              {profile?.avatarUrl && (
                <ActionButton
                  variant="secondary"
                  disabled={!isOnline || photoAction.pending}
                  onClick={() => void photoAction.run(null)}
                  aria-label={t('account.profile.removePhoto')}
                >
                  <Trash2 className="h-4 w-4 text-danger" aria-hidden="true" />
                  <span className="sr-only md:not-sr-only">{t('account.profile.removePhoto')}</span>
                </ActionButton>
              )}
            </div>
            {photoAction.error && (
              <p role="alert" className="text-caption text-danger">
                {photoAction.error.message}
              </p>
            )}
          </div>
        </div>

        <form
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void saveAction.run();
          }}
        >
          <div>
            <label htmlFor="profile-name" className="mb-1 block text-label font-medium text-ink">
              {t('account.profile.name')}
            </label>
            <input
              id="profile-name"
              type="text"
              autoComplete="name"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={INPUT_CLS}
            />
          </div>

          <div>
            <label
              htmlFor="profile-username"
              className="mb-1 block text-label font-medium text-ink"
            >
              {t('account.profile.username')}
            </label>
            <input
              id="profile-username"
              type="text"
              value={`@${session.username}`}
              readOnly
              aria-describedby="profile-username-hint"
              className={`${INPUT_CLS} bg-surface-2 text-ink-2`}
            />
            <p id="profile-username-hint" className="mt-1 text-caption text-ink-2">
              {isOwner ? t('account.profile.usernameHint') : t('account.profile.usernameHintStaff')}
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="profile-phone" className="mb-1 block text-label font-medium text-ink">
                {t('account.profile.phone')}
              </label>
              <input
                id="profile-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="+91 98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                aria-describedby="profile-phone-hint"
                className={INPUT_CLS}
              />
              <p id="profile-phone-hint" className="mt-1 text-caption text-ink-2">
                {t('account.profile.phoneHint')}
              </p>
            </div>
            <div>
              <label
                htmlFor="profile-language"
                className="mb-1 block text-label font-medium text-ink"
              >
                {t('account.profile.language')}
              </label>
              <select
                id="profile-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                className={`${INPUT_CLS} cursor-pointer`}
              >
                {SUPPORTED_LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {t(`language.${code}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {saveAction.error && (
            <p role="alert" className="text-caption text-danger">
              {saveAction.error.message}
            </p>
          )}
          {notice && (
            <p role="status" className="text-caption font-medium text-success">
              {notice}
            </p>
          )}
          <ActionButton type="submit" pending={saveAction.pending} disabled={!isOnline || !dirty}>
            {t('account.profile.save')}
          </ActionButton>
        </form>
      </AccountCard>

      {isOwner && (
        <AccountCard title={t('account.email.title')} subtitle={t('account.email.subtitle')}>
          {editingEmail || !profile?.email ? (
            profile || isOnline ? (
              <EmailVerifyPanel
                initialEmail={editingEmail ? '' : (profile?.email ?? '')}
                onCancel={profile?.email ? () => setEditingEmail(false) : undefined}
                onVerified={async (next) => {
                  setEditingEmail(false);
                  const fresh = next ?? (await accountRepo.fetchProfile());
                  if (fresh) setProfile(fresh);
                  setNotice(t('account.email.verifiedDone'));
                }}
              />
            ) : null
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-2 text-ink-2">
                  <Mail className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-body font-medium text-ink">{profile.email}</p>
                  {profile.emailVerifiedAt ? (
                    <p className="inline-flex items-center gap-1 text-caption font-medium text-success">
                      <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('account.email.verified')}
                    </p>
                  ) : (
                    <p className="inline-flex items-center gap-1 text-caption font-medium text-warning">
                      <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('account.email.notVerified')}
                    </p>
                  )}
                </div>
              </div>
              <ActionButton
                variant="secondary"
                disabled={!isOnline}
                onClick={() => setEditingEmail(true)}
              >
                {t('account.email.change')}
              </ActionButton>
            </div>
          )}
        </AccountCard>
      )}

      {profile?.createdAt && (
        <p className="px-1 text-caption text-ink-3">
          {t('account.memberSince', {
            date: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(
              new Date(profile.createdAt),
            ),
          })}
        </p>
      )}
    </div>
  );
}
