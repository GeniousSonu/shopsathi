import { useEffect } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { LogOut, MoreHorizontal, Package, ReceiptText, Users } from 'lucide-react';
import { LanguageSwitcher } from './LanguageSwitcher';
import { TillivoLogo } from './TillivoLogo';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useAuth } from '../features/auth/AuthContext';
import { businessRepo } from '../data/repos/businessRepo';
import { db } from '../lib/db';
import { requestPersistentStorage } from '../data/sync/syncEngine';

export function AppShell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const { session, organization, business, logout, refreshSession } = useAuth();
  const pendingCount =
    useLiveQuery(() => db.outbox.where('status').equals('pending').count(), []) ?? 0;
  const orgBusinesses =
    useLiveQuery(
      () => (session ? db.businesses.where('orgId').equals(session.orgId).toArray() : []),
      [session?.orgId],
    ) ?? [];

  useEffect(() => {
    void requestPersistentStorage();
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = [
    { to: '/bill', label: t('nav.bill'), icon: ReceiptText, show: true },
    { to: '/items', label: t('nav.items'), icon: Package, show: true },
    { to: '/customers', label: t('nav.customers'), icon: Users, show: true },
    {
      to: '/more',
      label: t('nav.more'),
      icon: MoreHorizontal,
      show: session?.role !== 'cashier',
    },
  ].filter((item) => item.show);

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <header className="sticky top-0 z-10 h-14 border-b border-border bg-surface px-4 flex items-center">
        <div className="mx-auto flex w-full max-w-[560px] items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Link to={session ? '/bill' : '/'} className="inline-flex items-center shrink-0" aria-label={t('app.name')}>
              <TillivoLogo size={28} />
            </Link>
            {session?.role === 'owner' && orgBusinesses.length > 1 ? (
              <select
                aria-label={t('more.businesses')}
                value={session.activeBusinessId}
                onChange={(e) => {
                  void businessRepo
                    .switchActiveBusiness(e.target.value)
                    .then(() => refreshSession());
                }}
                className="max-w-[140px] truncate bg-transparent text-heading text-ink cursor-pointer"
              >
                {orgBusinesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-heading text-ink truncate">
                {business?.name ?? t('app.name')}
              </span>
            )}
            <Link
              to={session ? '/sync' : '/offline'}
              className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-sm px-2 text-caption font-medium ${
                isOnline && pendingCount === 0
                  ? 'bg-success-soft text-success'
                  : 'bg-warning-soft text-warning'
              }`}
              role="status"
              aria-live="polite"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isOnline && pendingCount === 0 ? 'bg-success' : 'bg-warning'
                }`}
                aria-hidden="true"
              />
              <span>
                {!isOnline
                  ? pendingCount > 0
                    ? t('sync.offlinePending', { count: pendingCount })
                    : t('status.offline')
                  : pendingCount > 0
                    ? t('sync.offlinePending', { count: pendingCount })
                    : t('sync.synced')}
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher />
            {session && (
              <button
                type="button"
                onClick={() => void handleLogout()}
                aria-label={t('nav.logout')}
                className="inline-flex items-center justify-center rounded-md border border-border bg-surface min-h-touch min-w-touch px-2 text-ink-2"
              >
                <LogOut className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </header>

      {organization?.isDemo && (
        <div
          role="status"
          className="border-b border-border bg-accent-soft px-4 py-1.5 text-center text-caption font-medium text-accent"
        >
          {t('demo.banner')}
        </div>
      )}

      {!isOnline && (
        <div
          role="alert"
          className="border-b border-border bg-warning-soft px-4 py-2 text-center text-caption font-medium text-warning"
        >
          {t('status.offlineBanner')}
        </div>
      )}

      <main className="flex-1 p-4 pb-20">
        <Outlet />
      </main>

      {session && (
        <nav
          aria-label="Primary"
          className="fixed bottom-0 inset-x-0 z-10 h-16 border-t border-border bg-surface"
        >
          <div
            className={`mx-auto grid h-full max-w-[560px] ${
              navItems.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
            }`}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `flex flex-col items-center justify-center gap-0.5 text-caption font-medium ${
                      isActive ? 'text-accent' : 'text-ink-2'
                    }`
                  }
                >
                  <Icon className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
