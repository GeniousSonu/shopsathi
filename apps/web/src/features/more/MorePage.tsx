import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BarChart3,
  Building2,
  ClipboardList,
  RefreshCw,
  RotateCcw,
  Settings,
  Tag,
  UserCog,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';

export function MorePage() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const isOwner = session?.role === 'owner';

  const links = [
    { to: '/returns', label: t('returns.title'), icon: RotateCcw, show: true },
    { to: '/labels', label: t('labels.title'), icon: Tag, show: true },
    { to: '/stock', label: t('stock.title'), icon: ClipboardList, show: true },
    { to: '/reports', label: t('more.reports'), icon: BarChart3, show: true },
    { to: '/staff', label: t('more.staff'), icon: UserCog, show: isOwner },
    { to: '/businesses', label: t('more.businesses'), icon: Building2, show: isOwner },
    { to: '/settings', label: t('more.settings'), icon: Settings, show: isOwner },
    { to: '/diagnostics', label: t('diagnostics.title'), icon: RefreshCw, show: isOwner },
    { to: '/sync', label: t('sync.title'), icon: RefreshCw, show: true },
  ].filter((l) => l.show);

  return (
    <section className="mx-auto max-w-[560px] space-y-4">
      <h1 className="text-title text-ink">{t('nav.more')}</h1>
      <ul className="divide-y divide-border rounded-md border border-border bg-surface">
        {links.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.to}>
              <Link
                to={item.to}
                className="p-4 flex items-center gap-3 min-h-[56px] text-body text-ink"
              >
                <Icon className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
