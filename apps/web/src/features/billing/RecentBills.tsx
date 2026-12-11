import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight } from 'lucide-react';
import { formatINR } from '@tillivo/shared';
import { billRepo } from '../../data/repos/billRepo';

/** Last few bills on the idle Bill screen: tap one to print or send it again. */
export function RecentBills({
  businessId,
  onOpen,
}: {
  businessId: string;
  onOpen: (billId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const rows = useLiveQuery(() => billRepo.listRecentBills(businessId, 5), [businessId]);
  if (!rows || rows.length === 0) return null;

  const locale = `${i18n.language}-IN`;
  const today = new Date().toDateString();
  const timeFmt = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' });
  const dayFmt = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <section
      aria-labelledby="recent-bills-title"
      className="rounded-md border border-border bg-surface"
    >
      <div className="flex items-center justify-between gap-2 px-3 pt-2">
        <h2 id="recent-bills-title" className="text-label text-ink-2">
          {t('recentBills.title')}
        </h2>
        <Link
          to="/bills"
          className="inline-flex items-center rounded-md px-2 min-h-touch text-label font-medium text-accent"
        >
          {t('bills.seeAll')}
        </Link>
      </div>
      <ul className="divide-y divide-border">
        {rows.map(({ bill, customerName }) => {
          const created = new Date(bill.createdAt);
          const when =
            created.toDateString() === today ? timeFmt.format(created) : dayFmt.format(created);
          return (
            <li key={bill.id}>
              <button
                type="button"
                onClick={() => onOpen(bill.id)}
                className="flex w-full items-center gap-3 px-3 min-h-[56px] text-left hover:bg-surface-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-label text-ink">
                    {customerName ?? t('recentBills.walkIn')}
                  </p>
                  <p className="truncate text-caption text-ink-2 tabular-nums">
                    {bill.billNo} · {when}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p
                    className={`text-label font-semibold tabular-nums ${
                      bill.status === 'void' ? 'text-ink-3 line-through' : 'text-ink'
                    }`}
                  >
                    {formatINR(bill.totalPaise, { locale: i18n.language })}
                  </p>
                  {bill.status === 'void' && (
                    <p className="text-caption text-danger">{t('billDone.voided')}</p>
                  )}
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
