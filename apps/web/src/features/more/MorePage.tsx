import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  BarChart3,
  Building2,
  ChevronRight,
  ClipboardList,
  LogOut,
  RefreshCw,
  RotateCcw,
  Settings,
  Tag,
  UserCog,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { db } from '../../lib/db';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export function MorePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { session, logout } = useAuth();
  const isOnline = useOnlineStatus();
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);

  const pendingCount =
    useLiveQuery(() => db.outbox.where('status').equals('pending').count(), []) ?? 0;

  const isOwner = session?.role === 'owner';

  const operations = [
    {
      to: '/returns',
      label: t('returns.title'),
      desc: 'Refund items or void completed bills',
      icon: RotateCcw,
      show: true,
    },
    {
      to: '/labels',
      label: t('labels.title'),
      desc: 'Print product barcode sticker sheets',
      icon: Tag,
      show: true,
    },
    {
      to: '/stock',
      label: t('stock.title'),
      desc: 'Adjust opening stock & inventory counts',
      icon: ClipboardList,
      show: true,
    },
    {
      to: '/reports',
      label: t('more.reports'),
      desc: 'Daily sales summary & cash close',
      icon: BarChart3,
      show: true,
    },
  ].filter((item) => item.show);

  const management = [
    {
      to: '/staff',
      label: t('more.staff'),
      desc: 'Manage cashiers, managers, and PINs',
      icon: UserCog,
      show: isOwner,
    },
    {
      to: '/businesses',
      label: t('more.businesses'),
      desc: 'Switch or add shop locations',
      icon: Building2,
      show: isOwner,
    },
  ].filter((item) => item.show);

  const appAccount = [
    {
      to: '/settings',
      label: t('more.settings'),
      desc: 'Receipt footer, printer paper, UPI & WhatsApp',
      icon: Settings,
      show: isOwner,
      badge: null as string | null,
    },
    {
      to: '/sync',
      label: t('sync.title'),
      desc: 'Offline queue & cloud sync status',
      icon: RefreshCw,
      show: true,
      badge: isOnline
        ? pendingCount > 0
          ? t('sync.offlinePending', { count: pendingCount })
          : t('sync.synced')
        : t('status.offline'),
    },
    {
      to: '/diagnostics',
      label: t('diagnostics.title'),
      desc: 'Local database & device health checks',
      icon: Activity,
      show: isOwner,
      badge: null as string | null,
    },
  ].filter((item) => item.show);

  const renderGroup = (
    title: string,
    items: Array<{
      to: string;
      label: string;
      desc: string;
      icon: typeof Settings;
      badge?: string | null;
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
                  <div className="flex items-center gap-2 shrink-0">
                    {item.badge && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-caption font-medium ${
                          isOnline && pendingCount === 0
                            ? 'bg-success-soft text-success'
                            : 'bg-warning-soft text-warning'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                    <ChevronRight className="h-4 w-4 text-ink-3" aria-hidden="true" />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <section className="mx-auto max-w-[760px] space-y-6">
      <h1 className="text-title text-ink">{t('nav.more')}</h1>

      {renderGroup('Operations', operations)}
      {renderGroup('Management', management)}
      {renderGroup('App & Account', appAccount)}

      <div className="pt-2">
        <button
          type="button"
          onClick={() => setConfirmLogoutOpen(true)}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-danger/30 bg-danger-soft px-4 min-h-touch text-label font-semibold text-danger"
        >
          <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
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
            {pendingCount > 0 ? (
              <p className="rounded-md bg-warning-soft p-3 text-label text-warning">
                {pendingCount} offline change(s) have not synced yet. Sync before signing out to
                avoid losing local data.
              </p>
            ) : (
              <p className="text-label text-ink-2">
                You will need your password or PIN to sign back in.
              </p>
            )}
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
                disabled={pendingCount > 0}
                onClick={async () => {
                  setConfirmLogoutOpen(false);
                  await logout();
                  navigate('/login');
                }}
                className="inline-flex items-center justify-center rounded-md bg-danger px-4 min-h-touch text-label font-semibold text-white disabled:opacity-40"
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
