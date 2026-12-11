import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Search } from 'lucide-react';
import { formatINR, hasPermission } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import {
  billRepo,
  type BillHistoryRow,
  type BillPeriod,
  type PaymentMethod,
} from '../../data/repos/billRepo';

const PERIODS: BillPeriod[] = ['today', 'yesterday', '7d', '30d', 'all'];
const METHODS: Array<PaymentMethod | 'all'> = ['all', 'cash', 'upi', 'credit'];
const PAGE = 50;

const chip = (active: boolean) =>
  `shrink-0 rounded-full border px-3.5 min-h-touch text-label font-medium transition-colors ${
    active
      ? 'border-accent-border bg-accent-soft text-accent font-semibold'
      : 'border-border bg-surface text-ink-2 hover:text-ink'
  }`;

/** Every bill of the shop: filter by day and payment, search by bill no., name or phone. */
export function BillsPage() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const membership = session
    ? {
        role: session.role,
        active: true,
        permissions: session.permissions,
        maxDiscountPercent: session.maxDiscountPercent,
      }
    : null;
  // Cashiers see the bills they made; owners and managers see the whole shop.
  const seesAll = hasPermission(membership, 'can_view_all_reports');

  const [period, setPeriod] = useState<BillPeriod>('today');
  const [method, setMethod] = useState<PaymentMethod | 'all'>('all');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [rows, setRows] = useState<BillHistoryRow[] | null>(null);
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    setShown(PAGE);
    void billRepo
      .listBillHistory({
        orgId: session.orgId,
        businessId: session.activeBusinessId,
        period,
        query: debouncedQuery,
        method,
        createdBy: seesAll ? null : session.userId,
      })
      .then((res) => {
        if (!cancelled) setRows(res);
      });
    return () => {
      cancelled = true;
    };
  }, [session, period, method, debouncedQuery, seesAll]);

  const locale = `${i18n.language}-IN`;
  const money = (paise: number) => formatINR(paise, { locale: i18n.language });

  const summary = useMemo(() => {
    const live = (rows ?? []).filter((r) => r.bill.status !== 'void');
    return {
      count: live.length,
      totalPaise: live.reduce((s, r) => s + r.bill.totalPaise, 0),
      returnedPaise: live.reduce((s, r) => s + r.returnedPaise, 0),
    };
  }, [rows]);

  // Group the visible rows by local day, with each day's total.
  const groups = useMemo(() => {
    const out: Array<{ key: string; label: string; totalPaise: number; rows: BillHistoryRow[] }> =
      [];
    const today = new Date();
    const yesterday = new Date(today.getTime() - 86_400_000);
    const dayFmt = new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: (rows ?? []).some(
        (r) => new Date(r.bill.createdAt).getFullYear() !== today.getFullYear(),
      )
        ? 'numeric'
        : undefined,
    });
    for (const row of (rows ?? []).slice(0, shown)) {
      const d = new Date(row.bill.createdAt);
      const key = d.toDateString();
      let group = out[out.length - 1];
      if (!group || group.key !== key) {
        const label =
          key === today.toDateString()
            ? t('bills.periods.today')
            : key === yesterday.toDateString()
              ? t('bills.periods.yesterday')
              : dayFmt.format(d);
        group = { key, label, totalPaise: 0, rows: [] };
        out.push(group);
      }
      group.rows.push(row);
      if (row.bill.status !== 'void') group.totalPaise += row.bill.totalPaise;
    }
    return out;
  }, [rows, shown, locale, t]);

  const timeFmt = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' });

  return (
    <section className="mx-auto max-w-[960px] space-y-3">
      <div className="space-y-0.5">
        <h1 className="text-title text-ink">{t('bills.title')}</h1>
        {!seesAll && <p className="text-caption text-ink-2">{t('bills.ownOnly')}</p>}
      </div>

      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-3"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('bills.searchPlaceholder')}
          aria-label={t('bills.searchPlaceholder')}
          className="h-12 w-full rounded-md border border-border bg-surface pl-10 pr-3 text-body text-ink"
        />
      </div>

      {debouncedQuery ? (
        <p className="text-caption text-ink-2">{t('bills.searchAllDates')}</p>
      ) : (
        <div
          className="flex gap-2 overflow-x-auto pb-1"
          role="group"
          aria-label={t('bills.period')}
        >
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={period === p}
              onClick={() => setPeriod(p)}
              className={chip(period === p)}
            >
              {t(`bills.periods.${p}`)}
            </button>
          ))}
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t('bills.payment')}>
        {METHODS.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={method === m}
            onClick={() => setMethod(m)}
            className={chip(method === m)}
          >
            {m === 'all' ? t('bills.allPayments') : t(`bill.methods.${m}`)}
          </button>
        ))}
      </div>

      {rows && rows.length > 0 && (
        <p className="text-label text-ink tabular-nums" aria-live="polite">
          {t('bills.summary', { count: summary.count, total: money(summary.totalPaise) })}
          {summary.returnedPaise > 0 && (
            <span className="text-ink-2">
              {' · '}
              {t('bills.returnsTotal', { amount: money(summary.returnedPaise) })}
            </span>
          )}
        </p>
      )}

      {rows === null ? (
        <div className="space-y-2" aria-busy="true">
          <span className="sr-only">{t('app.loading')}</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-md bg-surface-2" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-md border border-border bg-surface p-6 text-center text-body text-ink-2">
          {debouncedQuery ? t('bills.noMatch', { query: debouncedQuery }) : t('bills.empty')}
        </p>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <section key={group.key} aria-label={group.label} className="space-y-1.5">
              <div className="flex items-baseline justify-between px-1 text-caption text-ink-2">
                <h2 className="font-semibold uppercase tracking-wider">{group.label}</h2>
                <span className="tabular-nums">{money(group.totalPaise)}</span>
              </div>
              <ul className="divide-y divide-border rounded-md border border-border bg-surface">
                {group.rows.map((row) => (
                  <li key={row.bill.id}>
                    <Link
                      to={`/bills/${row.bill.id}`}
                      className="flex items-center gap-3 px-3 min-h-[60px] py-2 hover:bg-surface-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-label text-ink">
                          {row.customerName ?? row.customerPhone ?? t('recentBills.walkIn')}
                        </p>
                        <p className="truncate text-caption text-ink-2 tabular-nums">
                          {row.bill.billNo} · {timeFmt.format(new Date(row.bill.createdAt))} ·{' '}
                          {t('bills.items', { count: row.itemCount })}
                        </p>
                      </div>
                      <div className="shrink-0 text-right space-y-0.5">
                        <p
                          className={`text-label font-semibold tabular-nums ${
                            row.bill.status === 'void' ? 'text-ink-3 line-through' : 'text-ink'
                          }`}
                        >
                          {money(row.bill.totalPaise)}
                        </p>
                        <p className="text-caption">
                          {row.bill.status === 'void' ? (
                            <span className="text-danger">{t('billDone.voided')}</span>
                          ) : row.returnedPaise > 0 ? (
                            <span className="text-warning">
                              {t('bills.returned', { amount: money(row.returnedPaise) })}
                            </span>
                          ) : (
                            <span className="text-ink-2">
                              {row.methods.map((m) => t(`bill.methods.${m}`)).join(' + ')}
                            </span>
                          )}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {rows.length > shown && (
            <button
              type="button"
              onClick={() => setShown((n) => n + PAGE)}
              className="w-full rounded-md border border-border bg-surface min-h-touch text-label font-medium text-ink hover:bg-surface-2"
            >
              {t('bills.showMore')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
