import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Printer } from 'lucide-react';
import { BRAND, formatINR, hasPermission, rupeesToPaise } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { reportsRepo, type DashboardReport } from '../../data/repos/reportsRepo';
import { whatsappRepo, type WaSessionView } from '../../data/repos/whatsappRepo';

export function ReportsPage() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();

  const [scope, setScope] = useState<'current' | 'all'>('current');
  const [days, setDays] = useState<1 | 7 | 30>(1);
  const [report, setReport] = useState<DashboardReport | null>(null);
  const [countedCash, setCountedCash] = useState('');
  const [dayCloseDiff, setDayCloseDiff] = useState<number | null>(null);
  const [waView, setWaView] = useState<WaSessionView | null>(null);
  const [waFailed24h, setWaFailed24h] = useState(0);

  const membership = session
    ? {
        role: session.role,
        active: true,
        permissions: session.permissions,
        maxDiscountPercent: session.maxDiscountPercent,
      }
    : null;
  const canViewProfit = hasPermission(membership, 'can_view_cost_profit');
  const canViewAll = hasPermission(membership, 'can_view_all_reports');
  const canExport = hasPermission(membership, 'can_export_data');

  const load = useCallback(async () => {
    if (!session) return;
    const data = await reportsRepo.computeReport({
      orgId: session.orgId,
      businessId: scope === 'all' && canViewAll ? 'all' : session.activeBusinessId,
      days,
      canViewProfit,
    });
    setReport(data);
  }, [session, scope, days, canViewAll, canViewProfit]);

  useEffect(() => {
    void load();
    if (session?.role === 'owner') {
      void whatsappRepo.getSessionStatus(session.orgId, true).then(setWaView);
      void whatsappRepo
        .getDashboardStats(session.orgId)
        .then((s) => setWaFailed24h(s.failedLast24h));
    }
  }, [load, session]);

  const handleDayClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !report) return;
    try {
      const countedPaise = rupeesToPaise(countedCash || '0');
      const { differencePaise } = await reportsRepo.recordDayClose({
        orgId: session.orgId,
        businessId: session.activeBusinessId,
        expectedCashPaise: report.cashPaise,
        countedCashPaise: countedPaise,
        userId: session.userId,
      });
      setDayCloseDiff(differencePaise);
    } catch {
      // Ignore invalid input
    }
  };

  const handleExportCsv = async () => {
    if (!session) return;
    const csv = await reportsRepo.buildSalesCsv(session.activeBusinessId);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${BRAND.slug}-sales-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!report) return null;

  return (
    <section className="mx-auto max-w-[1280px] space-y-4">
      <div className="flex items-center justify-between gap-2 print:hidden">
        <h1 className="text-title text-ink">{t('more.reports')}</h1>
        {canExport && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 min-h-touch text-label text-ink"
            >
              <Download className="h-4 w-4 text-ink-2" aria-hidden="true" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 min-h-touch text-label text-ink"
            >
              <Printer className="h-4 w-4 text-ink-2" aria-hidden="true" />
              <span>PDF</span>
            </button>
          </div>
        )}
      </div>

      {session?.role === 'owner' && waView && (
        <div className="rounded-md border border-border bg-surface p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-label text-ink">{t('wa.dashboardHealthTitle')}</p>
            <p className="text-caption text-ink-2">
              {waView.gatewayOnline ? t('wa.gatewayOnline') : t('wa.status.gatewayOffline')} ·{' '}
              {waView.status}
            </p>
          </div>
          <span className="rounded-sm bg-surface-2 px-2.5 py-1 text-caption text-ink tabular-nums">
            {t('wa.failedCount24h', { count: waFailed24h })}
          </span>
        </div>
      )}

      <div className="flex flex-wrap gap-2 print:hidden">
        {([1, 7, 30] as const).map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDays(d)}
            className={`rounded-sm border px-3 h-9 text-label ${
              days === d
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-ink-2'
            }`}
          >
            {t(`reports.days${d}`)}
          </button>
        ))}

        {canViewAll && (
          <button
            type="button"
            onClick={() => setScope((s) => (s === 'current' ? 'all' : 'current'))}
            className={`rounded-sm border px-3 h-9 text-label ${
              scope === 'all'
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-ink-2'
            }`}
          >
            {t('reports.allBusinesses')}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-md border border-border bg-surface p-3">
          <p className="text-caption text-ink-2">{t('reports.totalSales')}</p>
          <p className="text-title text-ink tabular-nums">
            {formatINR(report.totalSalesPaise, { locale: i18n.language })}
          </p>
          <p className="text-caption text-ink-2 tabular-nums">
            {t('reports.billsCount', { count: report.billsCount })}
          </p>
        </div>

        <div className="rounded-md border border-border bg-surface p-3">
          <p className="text-caption text-ink-2">{t('reports.paymentSplit')}</p>
          <p className="text-label text-ink tabular-nums">
            {t('bill.methods.cash')}: {formatINR(report.cashPaise, { locale: i18n.language })}
          </p>
          <p className="text-label text-ink tabular-nums">
            {t('bill.methods.upi')}: {formatINR(report.upiPaise, { locale: i18n.language })}
          </p>
        </div>

        {report.profitPaise !== null && (
          <div className="rounded-md border border-border bg-surface p-3">
            <p className="text-caption text-ink-2">{t('reports.profit')}</p>
            <p className="text-heading text-success tabular-nums">
              {formatINR(report.profitPaise, { locale: i18n.language })}
            </p>
          </div>
        )}

        <div className="rounded-md border border-border bg-surface p-3">
          <p className="text-caption text-ink-2">{t('reports.stockValue')}</p>
          <p className="text-heading text-ink tabular-nums">
            {formatINR(report.stockValuePaise, { locale: i18n.language })}
          </p>
          <p className="text-caption text-warning tabular-nums">
            {t('reports.lowStockCount', { count: report.lowStockCount })}
          </p>
        </div>
      </div>

      <div className="rounded-md border border-border bg-surface p-4 space-y-2">
        <h2 className="text-heading text-ink">{t('reports.topItems')}</h2>
        {report.topItems.length === 0 ? (
          <p className="text-label text-ink-2">{t('reports.noSales')}</p>
        ) : (
          <ul className="divide-y divide-border">
            {report.topItems.map((item) => (
              <li key={item.name} className="py-2 flex justify-between text-label">
                <span className="truncate">{item.name}</span>
                <span className="tabular-nums text-ink-2">
                  x{item.qty} · {formatINR(item.revenuePaise, { locale: i18n.language })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form
        onSubmit={(e) => void handleDayClose(e)}
        className="rounded-md border border-border bg-surface p-4 space-y-3 print:hidden"
      >
        <h2 className="text-heading text-ink">{t('reports.dayClose')}</h2>
        <p className="text-label text-ink-2 tabular-nums">
          {t('reports.expectedCash', {
            amount: formatINR(report.cashPaise, { locale: i18n.language }),
          })}
        </p>
        <div className="flex gap-2">
          <input
            type="text"
            inputMode="decimal"
            aria-label={t('reports.countedCash')}
            placeholder={t('reports.countedCash')}
            value={countedCash}
            onChange={(e) => setCountedCash(e.target.value)}
            className="flex-1 h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
          />
          <button
            type="submit"
            className="rounded-md bg-accent hover:bg-accent-hover px-4 min-h-touch text-label font-semibold text-on-accent"
          >
            {t('reports.saveDayClose')}
          </button>
        </div>
        {dayCloseDiff !== null && (
          <p className="text-label text-ink tabular-nums">
            {t('reports.difference', {
              amount: formatINR(dayCloseDiff, { locale: i18n.language }),
            })}
          </p>
        )}
      </form>
    </section>
  );
}
