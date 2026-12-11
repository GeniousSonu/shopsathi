import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import {
  BarChart3,
  Building2,
  ChevronRight,
  ClipboardList,
  History,
  Loader2,
  LogOut,
  MailWarning,
  MoreHorizontal,
  Package,
  ReceiptText,
  RotateCcw,
  Settings,
  Tag,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { BRAND } from '@tillivo/shared';
import { Avatar } from './Avatar';
import { LanguageSwitcher } from './LanguageSwitcher';
import { TillivoLogo } from './TillivoLogo';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useAppUpdate } from '../hooks/useAppUpdate';
import { useAuth } from '../features/auth/AuthContext';
import { businessRepo } from '../data/repos/businessRepo';
import { consumeResetNotice } from '../data/sync/silentSync';
import { subscribeGlobalErrors } from '../lib/globalErrors';
import { db } from '../lib/db';

const VERIFY_BANNER_KEY = 'tillivo:verify_banner_dismissed';

export function AppShell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isOnline = useOnlineStatus();
  const appUpdate = useAppUpdate();
  const { session, profile, business, accessEvaluation, supportContact, logout, refreshSession } =
    useAuth();
  const [verifyBannerDismissed, setVerifyBannerDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(VERIFY_BANNER_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showCalmOfflineLine, setShowCalmOfflineLine] = useState(false);
  const [resetNotice, setResetNotice] = useState(() => consumeResetNotice());
  const [globalErrorCode, setGlobalErrorCode] = useState<string | null>(null);

  useEffect(() => {
    return subscribeGlobalErrors((payload) => {
      setGlobalErrorCode(payload.code);
    });
  }, []);

  const pendingCount =
    useLiveQuery(() => db.outbox.where('status').equals('pending').count(), [session?.orgId]) ?? 0;
  const orgBusinesses =
    useLiveQuery(
      () => (session ? db.businesses.where('orgId').equals(session.orgId).toArray() : []),
      [session?.orgId],
    ) ?? [];

  useEffect(() => {
    if (isOnline) {
      setShowCalmOfflineLine(false);
      return;
    }
    const timer = setTimeout(() => setShowCalmOfflineLine(true), 10_000);
    return () => clearTimeout(timer);
  }, [isOnline]);

  const isOnboarding = pathname === '/onboarding';
  const isAuthenticatedShell = Boolean(session) && !isOnboarding;
  const isOwner = session?.role === 'owner';
  const displayName = profile?.displayName || session?.displayName || '';
  // Owners without a verified email can't reset their password by email: nudge until done.
  const showVerifyBanner =
    isOwner &&
    Boolean(profile) &&
    !profile?.emailVerifiedAt &&
    !verifyBannerDismissed &&
    !pathname.startsWith('/account') &&
    pathname !== '/verify-email';
  const dismissVerifyBanner = () => {
    setVerifyBannerDismissed(true);
    try {
      sessionStorage.setItem(VERIFY_BANNER_KEY, '1');
    } catch {
      // Private mode: the banner just stays hidden until reload.
    }
  };

  const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  const showEnvWarning =
    (import.meta.env.DEV || import.meta.env.MODE === 'preview') &&
    import.meta.env.MODE !== 'test' &&
    (!envUrl || !envKey || !/^https:\/\/.+\.supabase\.co/.test(envUrl));

  const handleConfirmLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      setConfirmLogoutOpen(false);
      navigate('/login');
    } finally {
      setLoggingOut(false);
    }
  };

  const handleLogoutClick = async () => {
    if (isOnline) {
      await handleConfirmLogout();
    } else if (pendingCount > 0) {
      setConfirmLogoutOpen(true);
    } else {
      await handleConfirmLogout();
    }
  };

  const bottomNavItems = [
    { to: '/bill', label: t('nav.bill'), icon: ReceiptText, show: true },
    { to: '/items', label: t('nav.items'), icon: Package, show: true },
    { to: '/customers', label: t('nav.customers'), icon: Users, show: true },
    {
      to: '/reports',
      label: t('reports.title', { defaultValue: 'Reports' }),
      icon: BarChart3,
      show: true,
    },
    {
      to: '/more',
      label: t('nav.more'),
      icon: MoreHorizontal,
      show: true,
    },
  ].filter((item) => item.show);

  const sidebarOps = [
    { to: '/bills', label: t('bills.title'), icon: History, show: true },
    { to: '/returns', label: t('returns.title'), icon: RotateCcw, show: true },
    { to: '/labels', label: t('labels.title'), icon: Tag, show: true },
    { to: '/stock', label: t('stock.title'), icon: ClipboardList, show: true },
  ].filter((item) => item.show);

  const sidebarShop = [
    { to: '/staff', label: t('more.staff'), icon: UserCog, show: isOwner },
    { to: '/businesses', label: t('more.businesses'), icon: Building2, show: isOwner },
    { to: '/settings', label: t('more.settings'), icon: Settings, show: isOwner },
  ].filter((item) => item.show);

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

        {resetNotice && (
          <div
            role="status"
            className="border-b border-accent-border bg-accent-soft px-4 py-2 text-center text-caption font-medium text-accent flex items-center justify-center gap-3"
          >
            <span>
              {t('reset.appResetNotice', {
                defaultValue: 'The app was reset. Please log in again.',
              })}
            </span>
            <button
              type="button"
              onClick={() => setResetNotice(false)}
              className="underline text-caption"
            >
              OK
            </button>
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

        <div className="px-3 py-3 border-b border-border">
          {isOwner && orgBusinesses.length > 1 ? (
            <select
              aria-label={t('more.businesses')}
              value={session?.activeBusinessId ?? ''}
              onChange={(e) => {
                void businessRepo.switchActiveBusiness(e.target.value).then(() => refreshSession());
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
                {t('nav.sectionOperations')}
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
                {t('nav.sectionShop')}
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
          <NavLink
            to="/account"
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-md px-2 py-2 transition-colors ${
                isActive ? 'bg-accent-soft' : 'hover:bg-surface-2'
              }`
            }
          >
            <Avatar name={displayName} src={profile?.avatarUrl} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label font-semibold text-ink">
                {displayName}
              </span>
              <span className="block truncate text-caption text-ink-2">{t('nav.account')}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
          </NavLink>
          <div className="flex items-center justify-between gap-2">
            <LanguageSwitcher />
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => void handleLogoutClick()}
              aria-label={t('nav.logout')}
              title={t('nav.logout')}
              className="inline-flex shrink-0 items-center justify-center rounded-md border border-border bg-surface min-h-touch min-w-touch text-ink-2 hover:text-danger disabled:opacity-60"
            >
              {loggingOut ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <LogOut className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Top Bar (clean: brand/shop name + business switcher + language) */}
        <header className="md:hidden sticky top-0 z-10 h-14 border-b border-border bg-surface px-4 flex items-center">
          <div className="flex w-full items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Link
                to="/bill"
                className="inline-flex items-center shrink-0"
                aria-label={BRAND.name}
              >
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
                  className="max-w-[160px] truncate bg-transparent text-heading text-ink cursor-pointer"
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
              <LanguageSwitcher />
              <Link
                to="/account"
                aria-label={t('nav.account')}
                className="inline-flex min-h-touch min-w-touch items-center justify-center rounded-full"
              >
                <Avatar name={displayName} src={profile?.avatarUrl} size="sm" />
              </Link>
            </div>
          </div>
        </header>

        {/* Thin non-blocking offline line only after > 10s offline */}
        {showCalmOfflineLine && (
          <div
            role="status"
            className="border-b border-border bg-surface-2 px-4 py-1.5 text-center text-caption text-ink-2"
          >
            {t('sync.calmOfflineLine', {
              defaultValue: 'No internet. Everything is saved on this phone.',
            })}
          </div>
        )}

        {/* New version ready. Normally it installs itself at once; this strip only appears
            when the update is being held back so a bill in progress is not lost. */}
        {appUpdate.status === 'ready' && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 border-b border-accent-border bg-accent-soft px-4 py-2 text-label text-ink"
          >
            <span>
              {appUpdate.heldForBusy ? t('pwa.update.heldForSale') : t('pwa.update.readyNow')}
            </span>
            <button
              type="button"
              onClick={() => void appUpdate.apply()}
              className="rounded px-2 py-1 text-caption font-semibold text-accent underline min-h-touch"
            >
              {t('pwa.update.applyNow')}
            </button>
          </div>
        )}

        {/* Global Unexpected Error Banner */}
        {globalErrorCode && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 border-b border-danger/30 bg-danger-soft px-4 py-2 text-label text-danger"
          >
            <span>
              {t('errors.globalSafe')} ({globalErrorCode})
            </span>
            <button
              type="button"
              onClick={() => setGlobalErrorCode(null)}
              className="rounded px-2 py-1 text-caption font-semibold underline min-h-touch"
            >
              {t('common.dismiss')}
            </button>
          </div>
        )}

        {showVerifyBanner && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 border-b border-accent-border bg-accent-soft px-4 py-1.5 text-label text-ink"
          >
            <span className="flex min-w-0 items-center gap-2">
              <MailWarning className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <span className="truncate">{t('account.email.bannerBody')}</span>
            </span>
            <span className="flex shrink-0 items-center">
              <Link
                to="/account"
                className="inline-flex min-h-touch items-center rounded px-2 font-semibold text-accent hover:underline"
              >
                {t('account.email.bannerAction')}
              </Link>
              <button
                type="button"
                onClick={dismissVerifyBanner}
                aria-label={t('common.dismiss')}
                className="inline-flex min-h-touch min-w-touch items-center justify-center rounded text-ink-2 hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </span>
          </div>
        )}

        {/* Access Control Read-Only Banner when plan has ended */}
        {accessEvaluation.state === 'read_only' && (
          <div
            role="alert"
            className="border-b border-danger/30 bg-danger-soft px-4 py-2.5 text-center text-label font-medium text-danger"
          >
            {t('access.planEnded', {
              contact: supportContact,
              defaultValue: `Your ${BRAND.name} plan has ended. Contact ${supportContact} to activate.`,
            })}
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
                        <Icon
                          className="h-5 w-5"
                          strokeWidth={isActive ? 2 : 1.75}
                          aria-hidden="true"
                        />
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

      {/* Gentle offline logout confirmation (never blocks logout, never asks for manual sync) */}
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
                onClick={() => void handleConfirmLogout()}
                className="inline-flex items-center justify-center rounded-md bg-danger px-4 min-h-touch text-label font-semibold text-white disabled:opacity-60"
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
