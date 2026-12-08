import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCcw, Search, XCircle } from 'lucide-react';
import { formatINR, hasPermission } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { returnRepo } from '../../data/repos/returnRepo';
import type { LocalBill, LocalBillItem } from '../../lib/db';

export function ReturnsPage() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Array<{ bill: LocalBill; items: LocalBillItem[] }>>([]);
  const [selected, setSelected] = useState<{ bill: LocalBill; items: LocalBillItem[] } | null>(
    null,
  );
  const [refundMethod, setRefundMethod] = useState<'cash' | 'upi' | 'coins' | 'credit'>('cash');
  const [reason, setReason] = useState('');
  const [restock, setRestock] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const membership = session
    ? {
        role: session.role,
        active: true,
        permissions: session.permissions,
        maxDiscountPercent: session.maxDiscountPercent,
      }
    : null;
  const canReturn = hasPermission(membership, 'can_return');
  const canVoid = hasPermission(membership, 'can_void_bill');

  const load = useCallback(async () => {
    if (!session) return;
    const list = await returnRepo.searchBills(session.activeBusinessId, query);
    setResults(list);
  }, [session, query]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleReturnAll = async () => {
    if (!session || !selected) return;
    await returnRepo.processReturn({
      orgId: session.orgId,
      businessId: session.activeBusinessId,
      billId: selected.bill.id,
      items: selected.items.map((i) => ({
        billItemId: i.id,
        variantId: i.variantId,
        qty: i.qty,
        refundPaise: i.lineTotalPaise,
        restock,
        damaged: !restock,
      })),
      refundMethod,
      reason: reason || 'Customer return',
      approvedBy: session.userId,
      userId: session.userId,
    });
    setStatusMsg(t('returns.returnDone'));
    setSelected(null);
    await load();
  };

  const handleVoid = async () => {
    if (!session || !selected) return;
    if (!window.confirm(t('returns.confirmVoid'))) return;
    await returnRepo.voidBill({
      orgId: session.orgId,
      businessId: session.activeBusinessId,
      billId: selected.bill.id,
      reason: reason || 'Voided',
      userId: session.userId,
    });
    setStatusMsg(t('returns.voidDone'));
    setSelected(null);
    await load();
  };

  return (
    <section className="mx-auto max-w-[900px] space-y-4">
      <h1 className="text-title text-ink">{t('returns.title')}</h1>

      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-3.5 h-5 w-5 text-ink-3"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <input
          type="search"
          aria-label={t('returns.searchPlaceholder')}
          placeholder={t('returns.searchPlaceholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full h-12 rounded-md border border-border bg-surface pl-10 pr-3 text-body text-ink"
        />
      </div>

      {statusMsg && (
        <div role="status" className="rounded-sm bg-success-soft px-3 py-2 text-label text-success">
          {statusMsg}
        </div>
      )}

      {selected ? (
        <div className="rounded-md border border-border bg-surface p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-heading text-ink tabular-nums">{selected.bill.billNo}</h2>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-label text-accent"
            >
              {t('stock.cancel')}
            </button>
          </div>

          <ul className="divide-y divide-border">
            {selected.items.map((item) => (
              <li key={item.id} className="py-2 flex justify-between text-label">
                <span>
                  {item.nameSnapshot} x{item.qty}
                </span>
                <span className="tabular-nums">
                  {formatINR(item.lineTotalPaise, { locale: i18n.language })}
                </span>
              </li>
            ))}
          </ul>

          <div className="space-y-2">
            <label htmlFor="return-reason" className="block text-label text-ink">
              {t('stock.note')}
            </label>
            <input
              id="return-reason"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(['cash', 'upi', 'coins', 'credit'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setRefundMethod(m)}
                className={`rounded-md border min-h-touch text-label ${
                  refundMethod === m
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-ink'
                }`}
              >
                {t(`returns.refundMethods.${m}`)}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-3 min-h-touch cursor-pointer">
            <input
              type="checkbox"
              checked={restock}
              onChange={(e) => setRestock(e.target.checked)}
              className="h-5 w-5 accent-accent"
            />
            <span className="text-label text-ink">{t('returns.restock')}</span>
          </label>

          <div className="flex flex-col gap-2">
            {canReturn && (
              <button
                type="button"
                onClick={() => void handleReturnAll()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-[56px] text-body font-semibold text-on-accent"
              >
                <RotateCcw className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('returns.processReturn')}</span>
              </button>
            )}

            {canVoid && selected.bill.status === 'completed' && (
              <button
                type="button"
                onClick={() => void handleVoid()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-danger bg-surface min-h-touch text-label font-medium text-danger"
              >
                <XCircle className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('returns.voidBill')}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface">
          {results.map(({ bill, items }) => (
            <li key={bill.id}>
              <button
                type="button"
                onClick={() => setSelected({ bill, items })}
                className="w-full text-left p-3 flex items-center justify-between gap-3 min-h-[56px]"
              >
                <div>
                  <p className="text-body font-medium text-ink tabular-nums">{bill.billNo}</p>
                  <p className="text-caption text-ink-2">
                    {bill.status === 'void' ? t('returns.voidedBadge') : `${items.length} items`}
                  </p>
                </div>
                <span className="text-body font-semibold text-ink tabular-nums">
                  {formatINR(bill.totalPaise, { locale: i18n.language })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
