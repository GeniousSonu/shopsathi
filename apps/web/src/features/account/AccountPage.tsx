import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, MonitorSmartphone, ShieldCheck, UserRound } from 'lucide-react';
import { Avatar } from '../../components/Avatar';
import { useAuth } from '../auth/AuthContext';
import { DevicesSection } from './DevicesSection';
import { ProfileSection } from './ProfileSection';
import { SecuritySection } from './SecuritySection';

export function AccountPage() {
  const { t } = useTranslation();
  const { session, profile } = useAuth();
  if (!session) return null;

  const name = profile?.displayName || session.displayName;
  const tabs = [
    { to: '/account', end: true, label: t('account.tabs.profile'), icon: UserRound },
    { to: '/account/security', end: false, label: t('account.tabs.security'), icon: ShieldCheck },
    {
      to: '/account/devices',
      end: false,
      label: t('account.tabs.devices'),
      icon: MonitorSmartphone,
    },
  ];

  return (
    <section className="mx-auto max-w-[760px] space-y-5">
      <header className="flex items-center gap-4">
        <Avatar name={name} src={profile?.avatarUrl} size="lg" />
        <div className="min-w-0">
          <h1 className="flex items-center gap-1.5 text-title text-ink">
            <span className="truncate">{name}</span>
            {profile?.emailVerifiedAt && (
              <BadgeCheck
                className="h-5 w-5 shrink-0 text-accent"
                aria-label={t('account.email.verified')}
              />
            )}
          </h1>
          <p className="truncate text-label text-ink-2">
            @{session.username}
            <span aria-hidden="true"> · </span>
            {t(`account.roles.${session.role}`)}
          </p>
        </div>
      </header>

      <nav
        aria-label={t('account.title')}
        className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-surface-2 p-1"
      >
        {tabs.map(({ to, end, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            replace
            className={({ isActive }) =>
              `inline-flex min-h-touch items-center justify-center gap-1.5 rounded-md px-2 text-label transition-colors ${
                isActive
                  ? 'bg-surface font-semibold text-ink shadow-sm'
                  : 'font-medium text-ink-2 hover:text-ink'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>

      <Routes>
        <Route index element={<ProfileSection />} />
        <Route path="security" element={<SecuritySection />} />
        <Route path="devices" element={<DevicesSection />} />
        <Route path="*" element={<Navigate to="/account" replace />} />
      </Routes>
    </section>
  );
}
