import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, ChevronRight, Download } from 'lucide-react';
import { db } from '../../lib/db';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { BILL_SHARED_KEY } from './BillShareCard';

const DISMISS_KEY = 'tillivo:setup_later';
/** Shops past their first few bills are set up; never nag them. */
const NEW_SHOP_MAX_BILLS = 10;

interface Step {
  id: string;
  label: string;
  hint: string;
  done: boolean;
  to?: string;
  onClick?: () => void;
}

/** Owner-only "Finish setup" card on the Bill screen for brand-new shops. */
export function SetupChecklist({ businessId, upiSet }: { businessId: string; upiSet: boolean }) {
  const { t } = useTranslation();
  const pwa = usePwaInstall();
  const [hidden, setHidden] = useState(() => sessionStorage.getItem(DISMISS_KEY) === '1');
  const counts = useLiveQuery(async () => {
    const [items, bills] = await Promise.all([
      db.variants.where('businessId').equals(businessId).count(),
      db.bills.where('businessId').equals(businessId).count(),
    ]);
    return { items, bills };
  }, [businessId]);

  if (hidden || !counts || counts.bills >= NEW_SHOP_MAX_BILLS) return null;

  const shared = localStorage.getItem(`${BILL_SHARED_KEY}:${businessId}`) === '1';
  const steps: Step[] = [
    {
      id: 'item',
      label: t('setup.addItem'),
      hint: t('setup.addItemHint'),
      done: counts.items > 0,
      to: '/items/new',
    },
    {
      id: 'upi',
      label: t('setup.upi'),
      hint: t('setup.upiHint'),
      done: upiSet,
      to: '/settings#set-upi',
    },
    {
      id: 'bill',
      label: t('setup.firstBill'),
      hint: t('setup.firstBillHint'),
      done: counts.bills > 0,
    },
    {
      id: 'share',
      label: t('setup.share'),
      hint: t('setup.shareHint'),
      done: shared,
    },
  ];
  // One-tap install where the browser offers it; elsewhere Settings shows the browser's steps.
  if (pwa.state === 'available' || pwa.state === 'manual') {
    steps.push({
      id: 'install',
      label: t('setup.install'),
      hint: t('setup.installHint'),
      done: false,
      ...(pwa.state === 'available' ? { onClick: () => void pwa.install() } : { to: '/settings' }),
    });
  }

  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return null;

  return (
    <section
      aria-labelledby="setup-title"
      className="rounded-md border border-accent-border bg-surface p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="setup-title" className="text-heading text-ink">
            {t('onboarding.checklistTitle')}
          </h2>
          <p className="text-caption text-ink-2 tabular-nums">
            {t('setup.progress', { done: doneCount, total: steps.length })}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            sessionStorage.setItem(DISMISS_KEY, '1');
            setHidden(true);
          }}
          className="shrink-0 rounded-sm px-2 min-h-touch text-label text-ink-2 hover:text-ink"
        >
          {t('onboarding.doLater')}
        </button>
      </div>

      <div
        className="h-1.5 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-label={t('onboarding.checklistTitle')}
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={doneCount}
      >
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-500"
          style={{ width: `${(doneCount / steps.length) * 100}%` }}
        />
      </div>

      <ol className="space-y-1">
        {steps.map((step) => {
          const body = (
            <>
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                  step.done ? 'bg-success text-on-accent' : 'border-2 border-border-strong'
                }`}
                aria-hidden="true"
              >
                {step.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  id={`setup-${step.id}-label`}
                  className={`block text-label ${step.done ? 'text-ink-3 line-through' : 'text-ink'}`}
                >
                  {step.label}
                  {step.done && <span className="sr-only"> ({t('setup.doneSr')})</span>}
                </span>
                {!step.done && (
                  <span id={`setup-${step.id}-hint`} className="block text-caption text-ink-2">
                    {step.hint}
                  </span>
                )}
              </span>
              {!step.done &&
                (step.onClick ? (
                  <Download className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                ) : step.to ? (
                  <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
                ) : null)}
            </>
          );
          const rowClass =
            'flex w-full items-center gap-3 rounded-md px-2 py-2 min-h-touch text-left';
          return (
            <li key={step.id}>
              {!step.done && step.to ? (
                <Link
                  to={step.to}
                  aria-labelledby={`setup-${step.id}-label`}
                  aria-describedby={`setup-${step.id}-hint`}
                  className={`${rowClass} hover:bg-surface-2`}
                >
                  {body}
                </Link>
              ) : !step.done && step.onClick ? (
                <button
                  type="button"
                  onClick={step.onClick}
                  aria-labelledby={`setup-${step.id}-label`}
                  aria-describedby={`setup-${step.id}-hint`}
                  className={`${rowClass} hover:bg-surface-2`}
                >
                  {body}
                </button>
              ) : (
                <div className={rowClass}>{body}</div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
