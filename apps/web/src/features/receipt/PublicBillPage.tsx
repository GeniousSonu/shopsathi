import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Coins, Download, MessageCircle, Phone, RefreshCw, Share2 } from 'lucide-react';
import { BRAND, formatINR, normalizeIndianPhone, toWaDigits } from '@tillivo/shared';
import { supabase } from '../../lib/supabase';
import { db } from '../../lib/db';
import { LanguageSwitcher } from '../../components/LanguageSwitcher';

interface PublicBillData {
  bill_no: string;
  status: string;
  created_at: string;
  total_paise: number;
  subtotal_paise: number;
  item_discount_paise: number;
  bill_discount_paise: number;
  coin_redeemed: number;
  coin_discount_paise: number;
  round_off_paise?: number;
  business: {
    name: string;
    address: string;
    phone: string;
    gstin: string | null;
    receipt_footer: string;
  };
  items: Array<{
    name: string;
    attributes?: { size?: string; color?: string };
    qty: number;
    mrp_paise?: number;
    unit_price_paise?: number;
    line_total_paise: number;
  }>;
  /** Added in receipt v2; older servers omit them. */
  payments?: Array<{ method: 'cash' | 'upi' | 'credit'; amount_paise: number }>;
  coins_earned?: number;
  customer_coin_balance: number;
}

// get_public_bill returns one jsonb object or null. Anything else (an array, a scalar, or an
// object without a bill number) is not a bill: fall back to the local copy instead of
// rendering an empty receipt.
function isPublicBillPayload(value: unknown): value is PublicBillData {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as { bill_no?: unknown }).bill_no === 'string'
  );
}

async function loadLocalBill(token: string): Promise<PublicBillData | null> {
  const bill = await db.bills.where('publicToken').equals(token).first();
  if (!bill) return null;
  const [biz, items, payments, coinRows] = await Promise.all([
    db.businesses.get(bill.businessId),
    db.billItems.where('billId').equals(bill.id).toArray(),
    db.payments.where('billId').equals(bill.id).toArray(),
    bill.customerId
      ? db.coinLedger.where('customerId').equals(bill.customerId).toArray()
      : Promise.resolve([]),
  ]);
  return {
    bill_no: bill.billNo,
    status: bill.status,
    created_at: bill.createdAt,
    total_paise: bill.totalPaise,
    subtotal_paise: bill.subtotalPaise,
    item_discount_paise: bill.itemDiscountPaise,
    bill_discount_paise: bill.billDiscountPaise,
    coin_redeemed: bill.coinRedeemed,
    coin_discount_paise: bill.coinDiscountPaise,
    round_off_paise: bill.roundOffPaise,
    business: {
      name: biz?.name ?? BRAND.name,
      address: biz?.address ?? '',
      phone: biz?.phone ?? '',
      gstin: biz?.gstin ?? null,
      receipt_footer: biz?.receiptFooter ?? '',
    },
    items: items.map((i) => ({
      name: i.nameSnapshot,
      attributes: i.attributesSnapshot,
      qty: i.qty,
      mrp_paise: i.mrpPaise,
      unit_price_paise: i.unitPricePaise,
      line_total_paise: i.lineTotalPaise,
    })),
    payments: payments
      .filter((p) => p.amountPaise > 0)
      .map((p) => ({ method: p.method, amount_paise: p.amountPaise })),
    coins_earned: coinRows
      .filter((r) => r.billId === bill.id && r.type === 'earn')
      .reduce((s, r) => s + r.coins, 0),
    customer_coin_balance: coinRows.reduce((s, r) => s + r.coins, 0),
  };
}

const RETRY_MS = 8000;
const MAX_RETRIES = 6;

/** The customer's digital receipt, opened from WhatsApp, a QR code, or a shared link. */
export function PublicBillPage() {
  const { token } = useParams<{ token: string }>();
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<PublicBillData | null>(null);
  const [loading, setLoading] = useState(true);
  const [retries, setRetries] = useState(0);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async (): Promise<PublicBillData | null> => {
    if (!token) return null;
    if (supabase && navigator.onLine) {
      const { data: rpcData, error } = await supabase.rpc('get_public_bill', { p_token: token });
      if (error) console.warn('[receipt] server lookup failed, trying this device', error.message);
      if (isPublicBillPayload(rpcData)) return rpcData;
    }
    // Same-device preview before the bill has synced.
    return loadLocalBill(token);
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    void load()
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load, retries]);

  // A bill made a moment ago may still be on its way from the shop's phone: keep checking.
  useEffect(() => {
    if (loading || data || retries >= MAX_RETRIES) return;
    const timer = window.setTimeout(() => setRetries((n) => n + 1), RETRY_MS);
    return () => window.clearTimeout(timer);
  }, [loading, data, retries]);

  useEffect(() => {
    if (data) document.title = `${data.business.name} · ${data.bill_no}`;
  }, [data]);

  if (loading) {
    return (
      <main className="min-h-screen bg-canvas px-4 py-6" aria-busy="true">
        <div className="mx-auto max-w-[440px] rounded-lg border border-border bg-surface p-5 space-y-4">
          <span className="sr-only">{t('app.loading')}</span>
          <div className="mx-auto h-6 w-40 animate-pulse rounded-sm bg-surface-2" />
          <div className="mx-auto h-4 w-56 animate-pulse rounded-sm bg-surface-2" />
          <div className="h-24 animate-pulse rounded-md bg-surface-2" />
          <div className="h-10 animate-pulse rounded-md bg-surface-2" />
        </div>
      </main>
    );
  }

  if (!data) {
    const stillTrying = retries < MAX_RETRIES;
    return (
      <main className="min-h-screen bg-canvas p-4 flex items-center justify-center">
        <div className="max-w-md w-full rounded-lg border border-border bg-surface p-6 text-center space-y-3">
          <h1 className="text-title text-ink">{t('receipt.notFoundTitle')}</h1>
          <p className="text-label text-ink-2">{t('publicBill.notFoundHint')}</p>
          {stillTrying ? (
            <p className="inline-flex items-center gap-2 text-caption text-ink-2" role="status">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              {t('publicBill.checkingAgain')}
            </p>
          ) : (
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setRetries(0);
              }}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 min-h-touch text-label font-medium text-ink"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {t('publicBill.tryAgain')}
            </button>
          )}
        </div>
      </main>
    );
  }

  const locale = i18n.language;
  const money = (paise: number) => formatINR(paise, { locale });
  const biz = data.business;
  const when = new Intl.DateTimeFormat(`${locale}-IN`, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(data.created_at));
  const discountPaise = data.item_discount_paise + data.bill_discount_paise;
  const mrpTotal = data.items.reduce(
    (sum, i) => sum + Math.max(i.mrp_paise ?? 0, i.unit_price_paise ?? 0) * i.qty,
    0,
  );
  const savedPaise = Math.max(0, mrpTotal - data.total_paise);
  const showSubtotal =
    discountPaise > 0 || data.coin_discount_paise > 0 || (data.round_off_paise ?? 0) !== 0;
  const isVoid = data.status === 'void';
  const shopPhone = biz.phone ? normalizeIndianPhone(biz.phone) : null;
  const coinsEarned = data.coins_earned ?? 0;
  const initials = biz.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

  const share = async () => {
    const url = window.location.href;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `${biz.name} · ${data.bill_no}`, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.warn('[receipt] share sheet failed, copying link instead', err);
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      console.warn('[receipt] clipboard unavailable', err);
    }
  };

  const action =
    'inline-flex items-center justify-center gap-2 rounded-md border border-border bg-surface px-3 min-h-touch text-label font-medium text-ink hover:bg-surface-2';

  return (
    <main className="min-h-screen bg-canvas px-4 py-6 print:bg-white print:p-0">
      <article className="mx-auto max-w-[440px] overflow-hidden rounded-lg border border-border bg-surface print:max-w-none print:rounded-none print:border-0">
        <header className="space-y-1 border-b border-dashed border-border-strong px-5 pb-4 pt-6 text-center">
          <div
            className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-md bg-accent-soft text-heading text-accent print:hidden"
            aria-hidden="true"
          >
            {initials || BRAND.name[0]}
          </div>
          <h1 className="text-title text-ink">{biz.name}</h1>
          {biz.address && <p className="text-caption text-ink-2">{biz.address}</p>}
          {biz.phone && <p className="text-caption text-ink-2 tabular-nums">{biz.phone}</p>}
          {biz.gstin && (
            <p className="text-caption text-ink-2">
              {t('publicBill.gstin')}: <span className="font-code">{biz.gstin}</span>
            </p>
          )}
        </header>

        <div className="flex items-center justify-between gap-3 px-5 py-3 text-caption text-ink-2">
          <span className="tabular-nums">
            {t('publicBill.billNo')} <span className="font-medium text-ink">{data.bill_no}</span>
          </span>
          <time dateTime={data.created_at} className="tabular-nums">
            {when}
          </time>
        </div>

        {isVoid && (
          <p
            role="status"
            className="mx-5 mb-2 rounded-md bg-danger-soft px-3 py-2 text-center text-label text-danger"
          >
            {t('publicBill.cancelled')}
          </p>
        )}

        <ul className="divide-y divide-border border-t border-border px-5">
          {data.items.map((item, idx) => {
            const unit = item.unit_price_paise ?? Math.round(item.line_total_paise / item.qty);
            const mrp = item.mrp_paise ?? 0;
            const details = [item.attributes?.size, item.attributes?.color].filter(Boolean);
            return (
              <li key={idx} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-body text-ink">{item.name}</p>
                  <p className="text-caption text-ink-2 tabular-nums">
                    {details.length > 0 && <span>{details.join(' · ')} · </span>}
                    {item.qty} × {money(unit)}
                    {mrp > unit && (
                      <span className="ml-1.5 text-ink-3 line-through">{money(mrp)}</span>
                    )}
                  </p>
                </div>
                <span className="shrink-0 text-body font-medium text-ink tabular-nums">
                  {money(item.line_total_paise)}
                </span>
              </li>
            );
          })}
        </ul>

        <dl className="space-y-1.5 border-t border-dashed border-border-strong px-5 py-4 text-label">
          {showSubtotal && (
            <div className="flex justify-between text-ink-2 tabular-nums">
              <dt>{t('publicBill.subtotal')}</dt>
              <dd>{money(data.subtotal_paise)}</dd>
            </div>
          )}
          {discountPaise > 0 && (
            <div className="flex justify-between text-ink-2 tabular-nums">
              <dt>{t('publicBill.discount')}</dt>
              <dd>−{money(discountPaise)}</dd>
            </div>
          )}
          {data.coin_discount_paise > 0 && (
            <div className="flex justify-between text-ink-2 tabular-nums">
              <dt>{t('receipt.coinsUsed', { count: data.coin_redeemed })}</dt>
              <dd>−{money(data.coin_discount_paise)}</dd>
            </div>
          )}
          {(data.round_off_paise ?? 0) !== 0 && (
            <div className="flex justify-between text-ink-2 tabular-nums">
              <dt>{t('publicBill.roundOff')}</dt>
              <dd>{money(data.round_off_paise ?? 0)}</dd>
            </div>
          )}
          <div className="flex items-baseline justify-between pt-1">
            <dt className="text-heading text-ink">{t('bill.total')}</dt>
            <dd className="text-display text-ink tabular-nums">{money(data.total_paise)}</dd>
          </div>
          {data.payments && data.payments.length > 0 && (
            <div className="flex justify-between text-ink-2 tabular-nums">
              <dt>{t('publicBill.paidBy')}</dt>
              <dd className="text-right">
                {data.payments
                  .map((p) => `${t(`publicBill.methods.${p.method}`)} ${money(p.amount_paise)}`)
                  .join(' + ')}
              </dd>
            </div>
          )}
        </dl>

        {savedPaise > 0 && !isVoid && (
          <p className="mx-5 mb-4 rounded-md bg-success-soft px-3 py-2 text-center text-label text-success">
            {t('publicBill.youSaved', { amount: money(savedPaise) })}
          </p>
        )}

        {(coinsEarned > 0 || data.customer_coin_balance > 0) && (
          <div className="mx-5 mb-4 flex items-center gap-3 rounded-md bg-accent-soft p-3">
            <Coins className="h-6 w-6 shrink-0 text-accent" strokeWidth={1.75} aria-hidden="true" />
            <div className="min-w-0">
              {coinsEarned > 0 && (
                <p className="text-label text-accent">
                  {t('publicBill.coinsEarned', { count: coinsEarned })}
                </p>
              )}
              <p className="text-caption text-ink-2">
                {t('receipt.coinBalance', { balance: data.customer_coin_balance })} ·{' '}
                {t('publicBill.coinsUseNext')}
              </p>
            </div>
          </div>
        )}

        <footer className="space-y-1 border-t border-dashed border-border-strong px-5 py-4 text-center">
          {biz.receipt_footer && <p className="text-label text-ink">{biz.receipt_footer}</p>}
          <p className="text-caption text-ink-2">{t('publicBill.thanks')}</p>
        </footer>
      </article>

      <div className="mx-auto mt-3 grid max-w-[440px] grid-cols-2 gap-2 print:hidden">
        <button type="button" onClick={() => window.print()} className={action}>
          <Download className="h-4 w-4 text-ink-2" aria-hidden="true" />
          {t('publicBill.savePdf')}
        </button>
        <button type="button" onClick={() => void share()} className={action}>
          <Share2 className="h-4 w-4 text-ink-2" aria-hidden="true" />
          {copied ? t('billDone.linkCopied') : t('billDone.share')}
        </button>
        {shopPhone && (
          <>
            <a href={`tel:${shopPhone}`} className={action}>
              <Phone className="h-4 w-4 text-ink-2" aria-hidden="true" />
              {t('publicBill.callShop')}
            </a>
            <a
              href={`https://wa.me/${toWaDigits(shopPhone)}?text=${encodeURIComponent(
                t('publicBill.waShopText', { billNo: data.bill_no }),
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className={action}
            >
              <MessageCircle className="h-4 w-4 text-success" aria-hidden="true" />
              {t('publicBill.messageShop')}
            </a>
          </>
        )}
      </div>

      <div className="mx-auto mt-6 flex max-w-[440px] flex-col items-center gap-3 text-center print:hidden">
        <LanguageSwitcher />
        <Link to="/" className="text-caption text-ink-3 hover:text-ink-2">
          {t('publicBill.poweredBy', { brand: BRAND.name })}
        </Link>
      </div>
    </main>
  );
}
