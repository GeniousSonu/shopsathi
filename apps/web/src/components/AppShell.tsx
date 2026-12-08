import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import {
  BarChart3,
  Building2,
  ClipboardList,
  LogOut,
  MoreHorizontal,
  Package,
  ReceiptText,
  RotateCcw,
  Settings,
  Tag,
  UserCog,
  Users,
} from 'lucide-react';
import { BRAND } from '@tillivo/shared';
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
  const { pathname } = useLocation();
  const isOnline = useOnlineStatus();
  const { session, organization, business, logout, refreshSession } = useAuth();
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);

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

  const isOnboarding = pathname === '/onboarding';
  const isAuthenticatedShell = Boolean(session) && !isOnboarding;
  const isOwner = session?.role === 'owner';

  const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  const showEnvWarning =
    (import.meta.env.DEV || import.meta.env.MODE === 'preview') &&
    import.meta.env.MODE !== 'test' &&
    (!envUrl || !envKey || !/^https:\/\/.+\.supabase\.co/.test(envUrl));

  const handleConfirmLogout = async () => {
    setConfirmLogoutOpen(false);
    await logout();
    navigate('/login');
  };

  const bottomNavItems = [
    { to: '/bill', label: t('nav.bill'), icon: ReceiptText, show: true },
    { to: '/items', label: t('nav.items'), icon: Package, show: true },
    { to: '/customers', label: t('nav.customers'), icon: Users, show: true },
    { to: '/reports', label: t('reports.title', { defaultValue: 'Reports' }), icon: BarChart3, show: true },
    {
      to: '/more',
      label: t('nav.more'),
      icon: MoreHorizontal,
      show: session?.role !== 'cashier',
    },
  ].filter((item) => item.show);

  const sidebarOps = [
    { to: '/returns', label: t('returns.title'), icon: RotateCcw, show: true },
    { to: '/labels', label: t('labels.title'), icon: Tag, show: true },
    { to: '/stock', label: t('stock.title'), icon: ClipboardList, show: true },
  ].filter((item) => item.show);

  const sidebarShop = [
    { to: '/staff', label: t('more.staff'), icon: UserCog, show: isOwner },
    { to: '/businesses', label: t('more.businesses'), icon: Building2, show: isOwner },
    { to: '/settings', label: t('more.settings'), icon: Settings, show: isOwner },
  ].filter((item) => item.show);

  const syncPill = (
    <Link
      to="/sync"
      className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-caption font-medium ${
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
  );

  if (!isAuthenticatedShell) {
    return (
      <div className="min-h-screen bg-canvas text-ink flex flex-col">
        <header className="sticky top-0 z-10 h-14 border-b border-border bg-surface px-4 flex items-center">
          <div className="mx-auto flex w-full max-w-[1040px] items-center justify-between gap-2">
            <Link
              to={isOnboarding ? '/onboarding' : '/'}
              className="inline-flex items-center gap-2.5 min-w-0"
            >
              <TillivoLogo size={28} decorative />
              <span className="text-heading font-semibold tracking-tight text-ink">
                {BRAND.name}
              </span>
            </Link>
            {!isOnboarding && <LanguageSwitcher />}
          </div>
        </header>

        {showEnvWarning && (
          <div
            role="alert"
            className="border-b border-danger/30 bg-danger-soft px-4 py-2 text-center text-caption font-medium text-danger"
          >
            Configuration warning: VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is missing or invalid
            for this build.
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

        <main className="flex-1 px-4 py-6 md:px-6 md:py-10">
          <Outlet />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col md:border-r md:border-border md:bg-surface md:sticky md:top-0 md:h-screen">
        <div className="h-14 px-4 border-b border-border flex items-center gap-2.5">
          <Link to="/bill" className="inline-flex items-center gap-2.5 min-w-0">
            <TillivoLogo size={28} decorative />
            <span className="text-heading font-semibold tracking-tight text-ink truncate">
              {BRAND.name}
            </span>
          </Link>
        </div>

        <div className="px-3 py-3 border-b border-border space-y-2">
          {isOwner && orgBusinesses.length > 1 ? (
            <select
              aria-label={t('more.businesses')}
              value={session?.activeBusinessId ?? ''}
              onChange={(e) => {
                void businessRepo
                  .switchActiveBusiness(e.target.value)
                  .then(() => refreshSession());
              }}
              className="w-full h-10 rounded-md border border-border bg-surface-2 px-2.5 text-label font-medium text-ink cursor-pointer"
            >
              {orgBusinesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="px-1 text-label font-semibold text-ink truncate">
              {business?.name ?? BRAND.name}
            </p>
          )}
          <div className="px-1">{syncPill}</div>
        </div>

        <nav aria-label="Sidebar" className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
          <div className="space-y-1">
            {bottomNavItems
              .filter((i) => i.to !== '/more')
              .map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-md px-3 min-h-[40px] text-label font-medium transition-colors ${
                        isActive
                          ? 'bg-accent-soft text-accent font-semibold'
                          : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
                      }`
                    }
                  >
                    <Icon className="h-4.5 w-4.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
          </div>

          {session?.role !== 'cashier' && (
            <div className="space-y-1">
              <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                Operations
              </p>
              {sidebarOps.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-md px-3 min-h-[38px] text-label transition-colors ${
                        isActive
                          ? 'bg-accent-soft text-accent font-semibold'
                          : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          )}

          {sidebarShop.length > 0 && (
            <div className="space-y-1">
              <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                Shop
              </p>
              {sidebarShop.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-md px-3 min-h-[38px] text-label transition-colors ${
                        isActive
                          ? 'bg-accent-soft text-accent font-semibold'
                          : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          )}
        </nav>

        <div className="p-3 border-t border-border space-y-2">
          <div className="flex items-center justify-between gap-2">
            <LanguageSwitcher />
            <button
              type="button"
              onClick={() => setConfirmLogoutOpen(true)}
              aria-label={t('nav.logout')}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 min-h-[38px] text-caption font-medium text-ink-2 hover:text-danger"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('nav.logout')}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Top Bar */}
        <header className="md:hidden sticky top-0 z-10 h-14 border-b border-border bg-surface px-4 flex items-center">
          <div className="flex w-full items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Link to="/bill" className="inline-flex items-center shrink-0" aria-label={BRAND.name}>
                <TillivoLogo size={26} decorative />
              </Link>
              {isOwner && orgBusinesses.length > 1 ? (
                <select
                  aria-label={t('more.businesses')}
                  value={session?.activeBusinessId ?? ''}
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
                  {business?.name ?? BRAND.name}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {syncPill}
              <LanguageSwitcher />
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

        <main className="flex-1 p-4 pb-24 md:p-6 md:pb-8">
          <Outlet />
        </main>

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="Primary"
          className="md:hidden fixed bottom-0 inset-x-0 z-10 h-16 border-t border-border bg-surface"
        >
          <div
            className="grid h-full"
            style={{ gridTemplateColumns: `repeat(${bottomNavItems.length}, minmax(0, 1fr))` }}
          >
            {bottomNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                      isActive ? 'text-accent font-semibold' : 'text-ink-2'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={`inline-flex items-center justify-center rounded-full px-3 py-0.5 ${
                          isActive ? 'bg-accent-soft text-accent' : ''
                        }`}
                      >
                        <Icon className="h-5 w-5" strokeWidth={isActive ? 2 : 1.75} aria-hidden="true" />
                      </span>
                      <span className="truncate max-w-full px-1">{item.label}</span>
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Logout Confirmation Modal (guards unsynced offline bills) */}
      {confirmLogoutOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-[400px] rounded-lg border border-border bg-surface p-5 shadow-sheet space-y-4">
            <h2 id="logout-dialog-title" className="text-heading text-ink">
              {t('nav.logout')}?
            </h2>
            {pendingCount > 0 ? (
              <p className="rounded-md bg-warning-soft p-3 text-label text-warning">
                {pendingCount} offline change(s) have not synced yet. Connect to the internet and
                sync before signing out to avoid losing local data.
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
                onClick={() => void handleConfirmLogout()}
                className="inline-flex items-center justify-center rounded-md bg-danger px-4 min-h-touch text-label font-semibold text-white disabled:opacity-40"
              >
                {t('nav.logout')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
