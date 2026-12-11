import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Coins, ExternalLink } from 'lucide-react';
import { SUPPORTED_LANGUAGES, formatINR, type SupportedLanguage } from '@tillivo/shared';
import type { CompletedBillBundle } from '../../data/repos/billRepo';
import { db, type LocalBusiness } from '../../lib/db';
import { BillShareCard } from './BillShareCard';

interface BillDoneProps {
  bundle: CompletedBillBundle;
  business: LocalBusiness | null;
  orgId: string;
  /** Cash change the cashier must hand back (fresh cash bills only). */
  changeDuePaise: number;
  /** Opened from "Recent bills" instead of just completed. */
  reopened: boolean;
  onNewBill: () => void;
}

export function BillDone({
  bundle,
  business,
  orgId,
  changeDuePaise,
  reopened,
  onNewBill,
}: BillDoneProps) {
  const { t, i18n } = useTranslation();
  const lang: SupportedLanguage = (SUPPORTED_LANGUAGES as readonly string[]).includes(i18n.language)
    ? (i18n.language as SupportedLanguage)
    : 'en';
  const { bill } = bundle;

  const customer = useLiveQuery(
    () => (bill.customerId ? db.customers.get(bill.customerId) : undefined),
    [bill.customerId],
  );
  const coinBalance = useLiveQuery(async () => {
    if (!bill.customerId) return null;
    const rows = await db.coinLedger.where('customerId').equals(bill.customerId).toArray();
    return rows.reduce((sum, r) => sum + r.coins, 0);
  }, [bill.customerId]);

  // Enter starts the next bill (barcode guns end every scan with Enter too).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.defaultPrevented || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(tag)) return;
      onNewBill();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onNewBill]);

  const when = new Intl.DateTimeFormat(`${lang}-IN`, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(bill.createdAt));
  const paymentLine = bundle.payments
    .filter((p) => p.amountPaise > 0)
    .map((p) => `${t(`bill.methods.${p.method}`)} ${formatINR(p.amountPaise, { locale: lang })}`)
    .join(' + ');
  const customerLabel = customer ? customer.name.trim() || customer.phone : null;
  const isVoid = bill.status === 'void';

  return (
    <section className="mx-auto max-w-xl space-y-3">
      <div className="rounded-md border border-border bg-surface p-5 text-center space-y-3">
        <div
          className={`mx-auto flex h-12 w-12 items-center justify-center rounded-md ${
            isVoid ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success'
          } ${reopened ? '' : 'animate-pop'}`}
        >
          <Check className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
        </div>
        <div className="space-y-0.5">
          <h1 className="text-title text-ink">
            {reopened ? t('billDone.reopenedTitle') : t('bill.doneTitle')}
          </h1>
          <p className="text-label text-ink-2 tabular-nums">
            {bill.billNo} · {when}
          </p>
        </div>
        <p className="text-display text-ink tabular-nums">
          {formatINR(bill.totalPaise, { locale: i18n.language })}
        </p>
        {paymentLine && <p className="text-label text-ink-2 tabular-nums">{paymentLine}</p>}
        {isVoid && (
          <p className="inline-flex rounded-sm bg-danger-soft px-2 py-0.5 text-caption font-medium text-danger">
            {t('billDone.voided')}
          </p>
        )}
        {changeDuePaise > 0 && (
          <div
            role="status"
            className="rounded-md bg-warning-soft px-3 py-2.5 text-heading text-warning tabular-nums"
          >
            {t('billDone.changeDue', {
              amount: formatINR(changeDuePaise, { locale: i18n.language }),
            })}
          </div>
        )}
        {customerLabel && (
          <p className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-label text-ink">
            <span className="font-semibold">{customerLabel}</span>
            {bundle.earnedCoins > 0 && (
              <span className="inline-flex items-center gap-1 rounded-sm bg-accent-soft px-2 py-0.5 text-caption font-medium text-accent">
                <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                {t('billDone.coinsEarned', { count: bundle.earnedCoins })}
              </span>
            )}
            {coinBalance != null && (
              <span className="text-caption text-ink-2 tabular-nums">
                {t('billDone.coinBalance', { count: coinBalance })}
              </span>
            )}
          </p>
        )}
      </div>

      <BillShareCard bundle={bundle} business={business} orgId={orgId} />

      <button
        type="button"
        onClick={onNewBill}
        className="inline-flex w-full items-center justify-center rounded-md bg-accent hover:bg-accent-hover min-h-[56px] px-4 text-body font-semibold text-on-accent"
      >
        {t('bill.newBill')}
      </button>
      <p className="hidden text-center text-caption text-ink-3 md:block">
        {t('billDone.scanNextHint')}
      </p>

      <Link
        to={`/b/${bill.publicToken}`}
        className="inline-flex w-full items-center justify-center gap-1.5 min-h-touch text-label text-accent"
      >
        <ExternalLink className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        <span>{t('receipt.viewPublic')}</span>
      </Link>
    </section>
  );
}
