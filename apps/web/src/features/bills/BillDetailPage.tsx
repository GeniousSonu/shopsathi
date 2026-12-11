import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Ban,
  ChevronRight,
  ExternalLink,
  ReceiptText,
  Repeat,
  RotateCcw,
} from 'lucide-react';
import { formatINR, hasPermission } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { billRepo, type BillHistoryDetail } from '../../data/repos/billRepo';
import { db, type LocalBusiness } from '../../lib/db';
import { BillShareCard } from '../billing/BillShareCard';

/** One bill in full: items, discounts, payment, customer, staff and everything since. */
export function BillDetailPage() {
  const { billId } = useParams<{ billId: string }>();
  const { t, i18n } = useTranslation();
  const { session, business: activeBusiness } = useAuth();
  const [detail, setDetail] = useState<BillHistoryDetail | null | undefined>(undefined);
  const [business, setBusiness] = useState<LocalBusiness | null>(null);

  const membership = session
    ? {
        role: session.role,
        active: true,
        permissions: session.permissions,
        maxDiscountPercent: session.maxDiscountPercent,
      }
    : null;
  const seesAll = hasPermission(membership, 'can_view_all_reports');
  const canViewCost = hasPermission(membership, 'can_view_cost_profit');
  const canReturn =
    hasPermission(membership, 'can_return') || hasPermission(membership, 'can_void_bill');

  useEffect(() => {
    if (!billId) return;
    let cancelled = false;
    void billRepo.getBillHistory(billId).then(async (d) => {
      if (cancelled) return;
      setDetail(d);
      if (d) {
        const biz =
          activeBusiness?.id === d.bundle.bill.businessId
            ? activeBusiness
            : ((await db.businesses.get(d.bundle.bill.businessId)) ?? null);
        if (!cancelled) setBusiness(biz);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [billId, activeBusiness]);

  const back = (
    <Link
      to="/bills"
      className="inline-flex items-center gap-1.5 min-h-touch text-label text-accent"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      <span>{t('bills.title')}</span>
    </Link>
  );

  if (detail === undefined) {
    return (
      <section className="mx-auto max-w-[720px] space-y-3" aria-busy="true">
        <span className="sr-only">{t('app.loading')}</span>
        <div className="h-40 animate-pulse rounded-md bg-surface-2" />
      </section>
    );
  }
  // Cashiers only open their own bills.
  if (!detail || !session || (!seesAll && detail.bundle.bill.createdBy !== session.userId)) {
    return (
      <section className="mx-auto max-w-[720px] space-y-3">
        {back}
        <p className="rounded-md border border-border bg-surface p-6 text-center text-body text-ink-2">
          {t('bills.notFound')}
        </p>
      </section>
    );
  }

  const { bundle, customer, events } = detail;
  const { bill, items, payments } = bundle;
  const locale = `${i18n.language}-IN`;
  const money = (paise: number) => formatINR(paise, { locale: i18n.language });
  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(iso),
    );
  const isVoid = bill.status === 'void';
  const returnedPaise = events
    .filter((e) => e.kind === 'return')
    .reduce((s, e) => s + (e.amountPaise ?? 0), 0);
  const discountPaise = bill.itemDiscountPaise + bill.billDiscountPaise;
  const costKnown = items.every((i) => (i.costSnapshotPaise ?? 0) > 0);
  const profitPaise =
    bill.totalPaise - items.reduce((s, i) => s + (i.costSnapshotPaise ?? 0) * i.qty, 0);
  const paymentLine = payments
    .filter((p) => p.amountPaise > 0)
    .map((p) => `${t(`bill.methods.${p.method}`)} ${money(p.amountPaise)}`)
    .join(' + ');
  const staffName = (name: string | null) =>
    name ?? (bill.createdBy === session.userId ? session.displayName : t('bills.someone'));

  const row = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-3 tabular-nums ${strong ? '' : 'text-ink-2'}`}>
      <dt>{label}</dt>
      <dd className={strong ? 'text-heading text-ink' : ''}>{value}</dd>
    </div>
  );

  return (
    <section className="mx-auto max-w-[720px] space-y-3">
      {back}

      <div className="rounded-md border border-border bg-surface p-4 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-title text-ink tabular-nums">
              {t('bills.detailTitle', { billNo: bill.billNo })}
            </h1>
            <p className="text-label text-ink-2">{when(bill.createdAt)}</p>
          </div>
          {isVoid ? (
            <span className="rounded-full bg-danger-soft px-2.5 py-0.5 text-caption font-semibold text-danger">
              {t('billDone.voided')}
            </span>
          ) : returnedPaise > 0 ? (
            <span className="rounded-full bg-warning-soft px-2.5 py-0.5 text-caption font-semibold text-warning">
              {t('bills.returned', { amount: money(returnedPaise) })}
            </span>
          ) : null}
        </div>
        <p
          className={`text-display tabular-nums ${isVoid ? 'text-ink-3 line-through' : 'text-ink'}`}
        >
          {money(bill.totalPaise)}
        </p>
        {paymentLine && <p className="text-label text-ink-2 tabular-nums">{paymentLine}</p>}
        <p className="text-caption text-ink-2">
          {t('bills.billedBy', { name: staffName(detail.createdByName) })}
          {bill.approvedBy &&
            ` · ${t('bills.approvedBy', { name: detail.approvedByName ?? t('bills.someone') })}`}
        </p>
      </div>

      {customer && (
        <Link
          to={`/customers/${customer.id}`}
          className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface p-4 hover:bg-surface-2"
        >
          <div className="min-w-0">
            <p className="text-caption text-ink-2">{t('bills.customer')}</p>
            <p className="truncate text-body font-medium text-ink">
              {customer.name.trim() || customer.phone}
            </p>
            <p className="text-caption text-ink-2 tabular-nums">
              {[
                customer.name.trim() ? customer.phone : null,
                bundle.earnedCoins > 0
                  ? t('billDone.coinsEarned', { count: bundle.earnedCoins })
                  : null,
                bill.coinRedeemed > 0 ? t('receipt.coinsUsed', { count: bill.coinRedeemed }) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
        </Link>
      )}

      <div className="rounded-md border border-border bg-surface">
        <h2 className="px-4 pt-3 text-heading text-ink">{t('bills.itemsTitle')}</h2>
        <ul className="divide-y divide-border px-4">
          {items.map((item) => {
            const returned = detail.returnedQtyByItem[item.id] ?? 0;
            const details = [
              item.attributesSnapshot.size,
              item.attributesSnapshot.color,
              item.barcodeSnapshot,
            ].filter(Boolean);
            return (
              <li key={item.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-body text-ink">{item.nameSnapshot}</p>
                  {details.length > 0 && (
                    <p className="truncate text-caption text-ink-3">{details.join(' · ')}</p>
                  )}
                  <p className="text-caption text-ink-2 tabular-nums">
                    {item.qty} × {money(item.unitPricePaise)}
                    {item.mrpPaise > item.unitPricePaise && (
                      <span className="ml-1.5 text-ink-3 line-through">{money(item.mrpPaise)}</span>
                    )}
                    {item.discountPaise > 0 &&
                      ` · ${t('publicBill.discount')} −${money(item.discountPaise)}`}
                  </p>
                  {returned > 0 && (
                    <p className="text-caption font-medium text-warning">
                      {t('bills.returnedQty', { count: returned })}
                    </p>
                  )}
                </div>
                <span className="shrink-0 text-body font-medium text-ink tabular-nums">
                  {money(item.lineTotalPaise)}
                </span>
              </li>
            );
          })}
        </ul>
        <dl className="space-y-1.5 border-t border-border px-4 py-3 text-label">
          {row(t('publicBill.subtotal'), money(bill.subtotalPaise))}
          {discountPaise > 0 && row(t('publicBill.discount'), `−${money(discountPaise)}`)}
          {bill.coinDiscountPaise > 0 &&
            row(
              t('receipt.coinsUsed', { count: bill.coinRedeemed }),
              `−${money(bill.coinDiscountPaise)}`,
            )}
          {bill.roundOffPaise !== 0 && row(t('publicBill.roundOff'), money(bill.roundOffPaise))}
          {row(t('bill.total'), money(bill.totalPaise), true)}
          {detail.creditPaise > 0 && row(t('bills.onCredit'), money(detail.creditPaise))}
          {canViewCost && costKnown && row(t('bills.profit'), money(profitPaise))}
        </dl>
      </div>

      <div className="rounded-md border border-border bg-surface p-4 space-y-3">
        <h2 className="text-heading text-ink">{t('bills.historyTitle')}</h2>
        <ol className="space-y-3">
          {events.map((e, idx) => {
            const Icon =
              e.kind === 'created'
                ? ReceiptText
                : e.kind === 'return'
                  ? RotateCcw
                  : e.kind === 'exchange'
                    ? Repeat
                    : Ban;
            return (
              <li key={`${e.kind}-${idx}`} className="flex gap-3">
                <span
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    e.kind === 'void'
                      ? 'bg-danger-soft text-danger'
                      : e.kind === 'return'
                        ? 'bg-warning-soft text-warning'
                        : 'bg-accent-soft text-accent'
                  }`}
                  aria-hidden="true"
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-label text-ink">
                    {e.kind === 'created' && t('bills.eventCreated', { name: staffName(e.by) })}
                    {e.kind === 'exchange' && t('bills.eventExchangeOf')}
                    {e.kind === 'return' &&
                      t('bills.eventReturn', {
                        items: (e.items ?? []).map((i) => `${i.name} ×${i.qty}`).join(', '),
                      })}
                    {e.kind === 'void' && t('bills.eventVoid')}
                  </p>
                  {e.kind === 'return' && (
                    <p className="text-caption text-ink-2 tabular-nums">
                      {t('bills.eventRefund', {
                        amount: money(e.amountPaise ?? 0),
                        method: t(`bills.refundMethods.${e.refundMethod ?? 'cash'}`),
                      })}
                    </p>
                  )}
                  {e.linkedBillId && (
                    <Link
                      to={`/bills/${e.linkedBillId}`}
                      className="inline-flex min-h-touch items-center text-caption font-medium text-accent"
                    >
                      {e.kind === 'exchange'
                        ? t('bills.openBill', { billNo: e.linkedBillNo ?? '' })
                        : t('bills.newBillFromExchange', { billNo: e.linkedBillNo ?? '' })}
                    </Link>
                  )}
                  {e.reason && (
                    <p className="text-caption text-ink-2">
                      {t('bills.reason', { reason: e.reason })}
                    </p>
                  )}
                  <p className="text-caption text-ink-3">
                    {when(e.at)}
                    {e.kind !== 'created' && e.by && ` · ${t('bills.by', { name: e.by })}`}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {!isVoid && <BillShareCard bundle={bundle} business={business} orgId={session.orgId} />}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {canReturn && !isVoid && (
          <Link
            to={`/returns?q=${encodeURIComponent(bill.billNo)}`}
            className="inline-flex items-center justify-center gap-2 rounded-md border border-border bg-surface px-3 min-h-touch text-label font-medium text-ink hover:bg-surface-2"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t('bills.returnOrExchange')}
          </Link>
        )}
        <Link
          to={`/b/${bill.publicToken}`}
          className="inline-flex items-center justify-center gap-1.5 rounded-md px-3 min-h-touch text-label text-accent"
        >
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          {t('receipt.viewPublic')}
        </Link>
      </div>
    </section>
  );
}
