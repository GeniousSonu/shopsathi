import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import {
  BarChart3,
  Building2,
  ChevronRight,
  ClipboardList,
  Loader2,
  LogOut,
  MonitorSmartphone,
  RotateCcw,
  Settings,
  ShieldCheck,
  Tag,
  UserCog,
  History,
} from 'lucide-react';
import { Avatar } from '../../components/Avatar';
import { useAuth } from '../auth/AuthContext';
import { db } from '../../lib/db';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export function MorePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { session, profile, logout } = useAuth();
  const isOnline = useOnlineStatus();
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const pendingCount =
    useLiveQuery(() => db.outbox.where('status').equals('pending').count(), [session?.orgId]) ?? 0;

  const isOwner = session?.role === 'owner';
  const isCashier = session?.role === 'cashier';

  const operations = [
    {
      to: '/bills',
      label: t('bills.title'),
      desc: t('more.desc.bills'),
      icon: History,
      show: true,
    },
    {
      to: '/returns',
      label: t('returns.title'),
      desc: t('more.desc.returns'),
      icon: RotateCcw,
      show: !isCashier,
    },
    {
      to: '/labels',
      label: t('labels.title'),
      desc: t('more.desc.labels'),
      icon: Tag,
      show: !isCashier,
    },
    {
      to: '/stock',
      label: t('stock.title'),
      desc: t('more.desc.stock'),
      icon: ClipboardList,
      show: !isCashier,
    },
    {
      to: '/reports',
      label: t('more.reports'),
      desc: t('more.desc.reports'),
      icon: BarChart3,
      show: !isCashier,
    },
  ].filter((item) => item.show);

  const management = [
    {
      to: '/staff',
      label: t('more.staff'),
      desc: t('more.desc.staff'),
      icon: UserCog,
      show: isOwner,
    },
    {
      to: '/businesses',
      label: t('more.businesses'),
      desc: t('more.desc.businesses'),
      icon: Building2,
      show: isOwner,
    },
  ].filter((item) => item.show);

  const appAccount = [
    {
      to: '/account/security',
      label: t('account.tabs.security'),
      desc: t('account.security.menuDesc'),
      icon: ShieldCheck,
      show: true,
    },
    {
      to: '/account/devices',
      label: t('account.tabs.devices'),
      desc: t('account.devices.menuDesc'),
      icon: MonitorSmartphone,
      show: true,
    },
    {
      to: '/settings',
      label: t('more.settings'),
      desc: t('more.desc.settings'),
      icon: Settings,
      show: isOwner,
    },
  ].filter((item) => item.show);

  const renderGroup = (
    title: string,
    items: Array<{
      to: string;
      label: string;
      desc: string;
      icon: typeof Settings;
    }>,
  ) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-2">
        <h2 className="px-1 text-[12px] font-semibold uppercase tracking-wider text-ink-2">
          {title}
        </h2>
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <Link
                  to={item.to}
                  className="px-4 py-3 flex items-center justify-between gap-3 min-h-[60px] hover:bg-surface-2/60 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface-2 text-ink-2">
                      <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-body font-medium text-ink truncate">{item.label}</p>
                      <p className="text-caption text-ink-2 truncate">{item.desc}</p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-ink-3 shrink-0" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  const handleLogoutClick = async () => {
    if (isOnline || pendingCount === 0) {
      setLoggingOut(true);
      try {
        await logout();
        navigate('/login');
      } finally {
        setLoggingOut(false);
      }
      return;
    }
    setConfirmLogoutOpen(true);
  };

  return (
    <section className="mx-auto max-w-[760px] space-y-6">
      <h1 className="text-title text-ink">{t('nav.more')}</h1>

      {session && (
        <Link
          to="/account"
          className="flex items-center gap-3 rounded-lg border border-border bg-surface p-4 transition-colors hover:bg-surface-2/60"
        >
          <Avatar
            name={profile?.displayName || session.displayName}
            src={profile?.avatarUrl}
            size="lg"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-heading text-ink">
              {profile?.displayName || session.displayName}
            </p>
            <p className="truncate text-caption text-ink-2">
              @{session.username} · {t(`account.roles.${session.role}`)}
            </p>
          </div>
          <span className="shrink-0 text-label font-medium text-accent">
            {t('account.viewProfile')}
          </span>
        </Link>
      )}

      {renderGroup('Operations', operations)}
      {renderGroup('Management', management)}
      {renderGroup('Account', appAccount)}

      <div className="pt-2">
        <button
          type="button"
          disabled={loggingOut}
          onClick={() => void handleLogoutClick()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-danger/30 bg-danger-soft px-4 min-h-touch text-label font-semibold text-danger disabled:opacity-60"
        >
          {loggingOut ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>{t('nav.logout')}</span>
        </button>
      </div>

      {confirmLogoutOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="more-logout-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-[400px] rounded-lg border border-border bg-surface p-5 shadow-sheet space-y-4">
            <h2 id="more-logout-title" className="text-heading text-ink">
              {t('nav.logout')}?
            </h2>
            <p className="text-label text-ink-2">
              {t('auth.offlineLogoutConfirm', {
                defaultValue:
                  'Some bills are saved on this phone and will upload when the internet is back. Log out anyway?',
              })}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmLogoutOpen(false)}
                className="inline-flex items-center justify-center rounded-md border border-border bg-surface px-4 min-h-touch text-label font-medium text-ink"
              >
                {t('common.cancel', { defaultValue: 'Cancel' })}
              </button>
              <button
                type="button"
                disabled={loggingOut}
                onClick={async () => {
                  setLoggingOut(true);
                  try {
                    setConfirmLogoutOpen(false);
                    await logout();
                    navigate('/login');
                  } finally {
                    setLoggingOut(false);
                  }
                }}
                className="inline-flex items-center justify-center rounded-md bg-danger px-4 min-h-touch text-label font-semibold text-white disabled:opacity-60"
              >
                {t('nav.logout')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
