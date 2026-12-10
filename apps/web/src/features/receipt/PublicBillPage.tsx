import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BRAND, formatINR } from '@tillivo/shared';
import { supabase } from '../../lib/supabase';
import { db } from '../../lib/db';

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
    line_total_paise: number;
  }>;
  customer_coin_balance: number;
}

function isPublicBillPayload(value: unknown): value is PublicBillData {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as { bill_no?: unknown }).bill_no === 'string'
  );
}

export function PublicBillPage() {
  const { token } = useParams<{ token: string }>();
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<PublicBillData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        if (supabase && navigator.onLine && token) {
          const { data: rpcData } = await supabase.rpc('get_public_bill', { p_token: token });
          // get_public_bill returns a single jsonb object or null. Anything else (an array,
          // a scalar, or an object without a bill number) means the response is not a bill,
          // so fall through to the local copy instead of rendering an empty receipt.
          if (isPublicBillPayload(rpcData) && !cancelled) {
            setData(rpcData);
            return;
          }
        }
        // Local fallback for same-device preview before cloud sync
        if (token) {
          const localBill = await db.bills.where('publicToken').equals(token).first();
          if (localBill && !cancelled) {
            const [biz, items, coinRows] = await Promise.all([
              db.businesses.get(localBill.businessId),
              db.billItems.where('billId').equals(localBill.id).toArray(),
              localBill.customerId
                ? db.coinLedger.where('customerId').equals(localBill.customerId).toArray()
                : Promise.resolve([]),
            ]);
            const balance = coinRows.reduce((s, r) => s + r.coins, 0);
            setData({
              bill_no: localBill.billNo,
              status: localBill.status,
              created_at: localBill.createdAt,
              total_paise: localBill.totalPaise,
              subtotal_paise: localBill.subtotalPaise,
              item_discount_paise: localBill.itemDiscountPaise,
              bill_discount_paise: localBill.billDiscountPaise,
              coin_redeemed: localBill.coinRedeemed,
              coin_discount_paise: localBill.coinDiscountPaise,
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
                line_total_paise: i.lineTotalPaise,
              })),
              customer_coin_balance: balance,
            });
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-4 text-body text-ink-2">
        {t('app.loading')}
      </div>
    );
  }

  if (!data) {
    return (
      <main className="min-h-screen bg-canvas p-4 flex items-center justify-center">
        <div className="max-w-md w-full rounded-md border border-border bg-surface p-6 text-center space-y-2">
          <h1 className="text-title text-ink">{t('receipt.notFoundTitle')}</h1>
          <p className="text-label text-ink-2">{t('receipt.notFoundDesc')}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-canvas p-4">
      <div className="mx-auto max-w-[480px] rounded-md border border-border bg-surface p-4 space-y-4">
        <div className="border-b border-border pb-3 text-center space-y-1">
          <h1 className="text-title text-ink">{data.business.name}</h1>
          {data.business.address && (
            <p className="text-caption text-ink-2">{data.business.address}</p>
          )}
          {data.business.phone && (
            <p className="text-caption text-ink-2 tabular-nums">{data.business.phone}</p>
          )}
          <p className="text-label text-ink pt-1 tabular-nums">{data.bill_no}</p>
        </div>

        <ul className="divide-y divide-border">
          {data.items.map((item, idx) => (
            <li key={idx} className="py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-body text-ink truncate">{item.name}</p>
                <p className="text-caption text-ink-2">
                  {[item.attributes?.size, `x${item.qty}`].filter(Boolean).join(' · ')}
                </p>
              </div>
              <span className="text-body font-medium text-ink tabular-nums">
                {formatINR(item.line_total_paise, { locale: i18n.language })}
              </span>
            </li>
          ))}
        </ul>

        <div className="border-t border-border pt-3 space-y-1">
          {data.coin_discount_paise > 0 && (
            <div className="flex justify-between text-label text-ink-2 tabular-nums">
              <span>{t('receipt.coinsUsed', { count: data.coin_redeemed })}</span>
              <span>-{formatINR(data.coin_discount_paise, { locale: i18n.language })}</span>
            </div>
          )}
          <div className="flex justify-between items-baseline pt-1">
            <span className="text-heading text-ink">{t('bill.total')}</span>
            <span className="text-display text-ink tabular-nums">
              {formatINR(data.total_paise, { locale: i18n.language })}
            </span>
          </div>
        </div>

        <div className="rounded-md bg-accent-soft p-3 text-center">
          <p className="text-label text-accent">
            {t('receipt.coinBalance', { balance: data.customer_coin_balance })}
          </p>
        </div>

        {data.business.receipt_footer && (
          <p className="text-center text-caption text-ink-2">{data.business.receipt_footer}</p>
        )}
      </div>
    </main>
  );
}
