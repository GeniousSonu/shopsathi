import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LogOut, Monitor, RefreshCw, Smartphone, Tablet, WifiOff } from 'lucide-react';
import { deviceKindFromLabel, relativeTimeParts } from '@tillivo/shared';
import { ActionButton } from '../../components/ActionButton';
import { Avatar } from '../../components/Avatar';
import { useAction } from '../../hooks/useAction';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { accountRepo, type DeviceSession } from '../../data/repos/accountRepo';
import { useAuth } from '../auth/AuthContext';
import { AccountCard } from './AccountCard';

const ACTIVE_NOW_MS = 2 * 60_000;
const KIND_ICON = { phone: Smartphone, tablet: Tablet, desktop: Monitor } as const;

interface PendingConfirm {
  title: string;
  body: string;
  confirmLabel: string;
  run: () => Promise<void>;
}

export function DevicesSection() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const isOnline = useOnlineStatus();
  const [devices, setDevices] = useState<DeviceSession[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Plain callback (not useAction): its identity must stay stable for the effect below.
  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setLoadError(null);
    try {
      setDevices(await accountRepo.listDevices(session));
    } catch (err) {
      const key = err instanceof Error ? err.message : '';
      setLoadError(t(i18n.exists(key) ? key : 'account.errors.server_error'));
    } finally {
      setLoading(false);
    }
  }, [session, t, i18n]);

  useEffect(() => {
    if (isOnline) void load();
  }, [isOnline, load]);

  const confirmAction = useAction(async () => {
    if (!confirm) return;
    await confirm.run();
    setConfirm(null);
    await load();
  });

  const { mine, team } = useMemo(() => {
    const list = devices ?? [];
    const own = list
      .filter((d) => d.isMine)
      .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
    const others = new Map<string, DeviceSession[]>();
    for (const d of list.filter((x) => !x.isMine)) {
      others.set(d.userId, [...(others.get(d.userId) ?? []), d]);
    }
    return { mine: own, team: [...others.values()] };
  }, [devices]);

  if (!session) return null;
  const isOwner = session.role === 'owner';
  const otherMine = mine.filter((d) => !d.isCurrent);

  const askSignOut = (d: DeviceSession) =>
    setConfirm({
      title: t('account.devices.confirmTitle'),
      body: t('account.devices.confirmBody', { device: d.label }),
      confirmLabel: t('account.devices.signOut'),
      run: async () => {
        await accountRepo.signOutDevice(d.id);
        setNotice(t('account.devices.signedOutOne'));
      },
    });

  if (!isOnline) {
    return (
      <p
        role="status"
        className="flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-4 text-label text-ink-2"
      >
        <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t('account.devices.offline')}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {notice && (
        <p
          role="status"
          className="rounded-md bg-success-soft px-3 py-2.5 text-label font-medium text-success"
        >
          {notice}
        </p>
      )}
      {loadError && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2.5 text-label text-danger">
          {loadError}
        </p>
      )}

      <AccountCard
        title={t('account.devices.title')}
        subtitle={t('account.devices.subtitle')}
        action={
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            aria-label={t('common.retry')}
            className="inline-flex min-h-touch min-w-touch items-center justify-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        }
      >
        {devices === null ? (
          <DeviceSkeleton />
        ) : (
          <>
            <ul className="divide-y divide-border rounded-md border border-border">
              {mine.length === 0 && (
                <li className="px-3 py-3 text-label text-ink-2">{t('account.devices.none')}</li>
              )}
              {mine.map((d) => (
                <DeviceRow
                  key={d.id}
                  device={d}
                  onSignOut={d.isCurrent ? undefined : () => askSignOut(d)}
                />
              ))}
            </ul>
            {otherMine.length > 0 && (
              <ActionButton
                variant="secondary"
                onClick={() =>
                  setConfirm({
                    title: t('account.devices.signOutOthers'),
                    body: t('account.devices.signOutOthersConfirm'),
                    confirmLabel: t('account.devices.signOutOthers'),
                    run: async () => {
                      const n = await accountRepo.signOutOtherDevices();
                      setNotice(t('account.devices.signedOutOthers', { count: n }));
                    },
                  })
                }
              >
                <LogOut className="h-4 w-4 text-danger" aria-hidden="true" />
                {t('account.devices.signOutOthers')}
              </ActionButton>
            )}
          </>
        )}
      </AccountCard>

      {isOwner && devices !== null && (
        <AccountCard
          title={t('account.devices.teamTitle')}
          subtitle={t('account.devices.teamSubtitle')}
        >
          {team.length === 0 ? (
            <p className="text-label text-ink-2">{t('account.devices.noTeam')}</p>
          ) : (
            <div className="space-y-4">
              {team.map((group) => {
                const person = group[0]!;
                const name = person.personName || t(`account.roles.${person.role}`);
                return (
                  <div key={person.userId} className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar name={name} src={person.personAvatarUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-label font-semibold text-ink">{name}</p>
                          <p className="text-caption text-ink-2">
                            {t(`account.roles.${person.role}`)} ·{' '}
                            {t('account.devices.deviceCount', { count: group.length })}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirm({
                            title: t('account.devices.signOutPersonTitle', { name }),
                            body: t('account.devices.signOutPersonBody', { name }),
                            confirmLabel: t('account.devices.signOutPerson'),
                            run: async () => {
                              await accountRepo.signOutPerson(person.userId);
                              setNotice(t('account.devices.signedOutPerson', { name }));
                            },
                          })
                        }
                        className="min-h-touch shrink-0 rounded-md px-2 text-label font-medium text-danger hover:bg-danger-soft"
                      >
                        {t('account.devices.signOutPerson')}
                      </button>
                    </div>
                    <ul className="divide-y divide-border rounded-md border border-border">
                      {group.map((d) => (
                        <DeviceRow key={d.id} device={d} onSignOut={() => askSignOut(d)} />
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </AccountCard>
      )}

      {confirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="device-confirm-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 md:items-center"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !confirmAction.pending) setConfirm(null);
          }}
        >
          <div className="w-full max-w-[420px] space-y-4 rounded-lg border border-border bg-surface p-5 shadow-sheet">
            <h2 id="device-confirm-title" className="text-heading text-ink">
              {confirm.title}
            </h2>
            <p className="text-label text-ink-2">{confirm.body}</p>
            {confirmAction.error && (
              <p role="alert" className="text-caption text-danger">
                {confirmAction.error.message}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <ActionButton
                variant="secondary"
                autoFocus
                disabled={confirmAction.pending}
                onClick={() => setConfirm(null)}
              >
                {t('common.cancel')}
              </ActionButton>
              <ActionButton
                variant="danger"
                pending={confirmAction.pending}
                onClick={() => void confirmAction.run()}
              >
                {confirm.confirmLabel}
              </ActionButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DeviceRow({ device, onSignOut }: { device: DeviceSession; onSignOut?: () => void }) {
  const { t, i18n } = useTranslation();
  const Icon = KIND_ICON[deviceKindFromLabel(device.label)];
  const lastSeenMs = Date.parse(device.lastSeenAt);
  const activeNow = device.isCurrent || Date.now() - lastSeenMs < ACTIVE_NOW_MS;
  const { value, unit } = relativeTimeParts(lastSeenMs);
  const lastActive = new Intl.RelativeTimeFormat(i18n.language, { numeric: 'auto' }).format(
    value,
    unit,
  );
  const signedIn = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(
    new Date(device.createdAt),
  );

  return (
    <li className="flex items-center justify-between gap-3 px-3 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md ${
            device.isCurrent ? 'bg-accent-soft text-accent' : 'bg-surface-2 text-ink-2'
          }`}
        >
          <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-label font-medium text-ink">
            <span className="truncate">{device.label}</span>
            {device.isCurrent && (
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-caption font-semibold text-accent">
                {t('account.devices.thisDevice')}
              </span>
            )}
          </p>
          <p className="text-caption text-ink-2">
            {activeNow ? (
              <span className="inline-flex items-center gap-1 font-medium text-success">
                <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
                {t('account.devices.activeNow')}
              </span>
            ) : (
              t('account.devices.lastActive', { time: lastActive })
            )}
            <span aria-hidden="true"> · </span>
            {t('account.devices.signedIn', { date: signedIn })}
          </p>
        </div>
      </div>
      {onSignOut && (
        <button
          type="button"
          onClick={onSignOut}
          className="min-h-touch shrink-0 rounded-md border border-border px-3 text-label font-medium text-danger hover:bg-danger-soft"
        >
          {t('account.devices.signOut')}
        </button>
      )}
    </li>
  );
}

function DeviceSkeleton() {
  return (
    <ul className="divide-y divide-border rounded-md border border-border" aria-hidden="true">
      {[0, 1].map((i) => (
        <li key={i} className="flex items-center gap-3 px-3 py-3">
          <span className="h-10 w-10 animate-pulse rounded-md bg-surface-2" />
          <span className="flex-1 space-y-2">
            <span className="block h-3 w-1/3 animate-pulse rounded bg-surface-2" />
            <span className="block h-3 w-1/2 animate-pulse rounded bg-surface-2" />
          </span>
        </li>
      ))}
    </ul>
  );
}
