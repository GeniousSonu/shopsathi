import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  Coins,
  ExternalLink,
  Link2,
  MessageCircle,
  Printer,
  QrCode,
  RefreshCw,
  Share2,
} from 'lucide-react';
import {
  BRAND,
  SUPPORTED_LANGUAGES,
  buildWhatsAppBillText,
  formatINR,
  getPublicBaseUrl,
  normalizeIndianPhone,
  toWaDigits,
  type ReceiptModel,
  type SupportedLanguage,
} from '@tillivo/shared';
import type { CompletedBillBundle } from '../../data/repos/billRepo';
import { whatsappRepo, type WaSessionView } from '../../data/repos/whatsappRepo';
import { printReceipt } from '../../device/printer';
import { shareBill } from '../../device/whatsapp';
import { db, type LocalBusiness } from '../../lib/db';

export const BILL_SHARED_KEY = 'tillivo:bill_shared';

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

const buttonBase =
  'inline-flex items-center justify-center gap-2 rounded-md min-h-touch px-3 text-label font-medium';
/** Print / Share / QR: icon over label on narrow phones so labels never wrap. */
const tileBase = `${buttonBase} flex-col gap-1 py-2 sm:flex-row sm:gap-2`;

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
  // The public link only works after the bill reaches the server.
  const linkPending = useLiveQuery(
    () =>
      db.outbox
        .where('table')
        .equals('bills')
        .filter((e) => e.rowId === bill.id && e.status !== 'done')
        .count(),
    [bill.id],
  );

  const [waSession, setWaSession] = useState<WaSessionView | null>(null);
  const [waOutboxId, setWaOutboxId] = useState<string | null>(null);
  const [waMsgStatus, setWaMsgStatus] = useState<string | null>(null);
  const [waNumber, setWaNumber] = useState('');
  const [waNumberError, setWaNumberError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);

  const publicUrl = `${getPublicBaseUrl(import.meta.env.VITE_PUBLIC_BASE_URL as string | undefined)}/b/${bill.publicToken}`;

  const receiptModel: ReceiptModel = useMemo(
    () => ({
      businessName: business?.name ?? BRAND.name,
      businessAddress: business?.address ?? '',
      businessPhone: business?.phone ?? '',
      gstin: business?.gstin ?? null,
      billNo: bill.billNo,
      createdAtIso: bill.createdAt,
      items: bundle.items.map((i) => ({
        name: i.nameSnapshot,
        size: i.attributesSnapshot.size,
        qty: i.qty,
        mrpPaise: i.mrpPaise,
        lineTotalPaise: i.lineTotalPaise,
      })),
      subtotalPaise: bill.subtotalPaise,
      discountPaise: bill.itemDiscountPaise + bill.billDiscountPaise,
      coinDiscountPaise: bill.coinDiscountPaise,
      coinsRedeemed: bill.coinRedeemed,
      coinsEarned: bundle.earnedCoins,
      totalPaise: bill.totalPaise,
      paymentSummary: bundle.payments
        .map((p) => `${p.method.toUpperCase()}: ${formatINR(p.amountPaise, { locale: lang })}`)
        .join(' + '),
      footer: business?.receiptFooter ?? '',
      publicUrl,
      language: lang,
    }),
    [bundle, bill, business, lang, publicUrl],
  );

  useEffect(() => {
    void whatsappRepo.getSessionStatus(orgId).then(setWaSession);
  }, [orgId]);

  useEffect(() => {
    if (!waOutboxId || !['queued', 'claimed', 'sent'].includes(waMsgStatus ?? '')) return;
    const timer = setInterval(async () => {
      const st = await whatsappRepo.getOutboxStatus(waOutboxId);
      if (st) setWaMsgStatus(st.status);
    }, 3000);
    return () => clearInterval(timer);
  }, [waOutboxId, waMsgStatus]);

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

  const markShared = () => {
    try {
      localStorage.setItem(`${BILL_SHARED_KEY}:${bill.businessId}`, '1');
    } catch (err) {
      console.warn('[bill] could not remember share step', err);
    }
  };

  const sendWhatsApp = async () => {
    setWaNumberError(null);
    let phone = customer?.phone ?? null;
    if (!phone && waNumber.trim()) {
      const e164 = normalizeIndianPhone(waNumber);
      if (!e164) {
        setWaNumberError(t('billDone.invalidNumber'));
        return;
      }
      phone = toWaDigits(e164);
    }
    markShared();

    const canAutoSend =
      waSession?.status === 'connected' &&
      waSession.gatewayOnline &&
      customer?.whatsappOk &&
      !waOutboxId;
    if (canAutoSend && business && customer) {
      const res = await whatsappRepo.queueOutboxMessage({
        orgId,
        businessId: business.id,
        toPhone: customer.phone,
        kind: 'bill',
        templateKey: 'bill',
        params: {
          shopName: business.name,
          billNo: bill.billNo,
          total: formatINR(bill.totalPaise, { locale: lang }),
          coinsLine: bundle.earnedCoins > 0 ? `Coins +${bundle.earnedCoins}` : '',
          billUrl: publicUrl,
        },
        lang,
        dedupeKey: `bill-${bill.id}`,
      });
      if (res.ok && res.outboxId) {
        setWaOutboxId(res.outboxId);
        setWaMsgStatus('queued');
        return;
      }
    }
    shareBill({ model: receiptModel, customerPhone: phone });
  };

  const shareLink = async () => {
    setShareError(null);
    markShared();
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${receiptModel.businessName} · ${bill.billNo}`,
          text: buildWhatsAppBillText({ ...receiptModel, publicUrl: null }),
          url: publicUrl,
        });
        return;
      } catch (err) {
        // The user closing the share sheet is not an error.
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.warn('[bill] share sheet failed, copying link instead', err);
      }
    }
    try {
      await navigator.clipboard.writeText(publicUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2500);
    } catch (err) {
      console.warn('[bill] clipboard unavailable', err);
      setShareError(publicUrl);
    }
  };

  const toggleQr = async () => {
    if (qrDataUrl) {
      setQrDataUrl(null);
      return;
    }
    markShared();
    setQrDataUrl(await QRCode.toDataURL(publicUrl, { width: 240, margin: 1 }));
  };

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

      <div className="rounded-md border border-border bg-surface p-4 space-y-3">
        <h2 className="text-heading text-ink">{t('billDone.sendTitle')}</h2>

        {customer?.phone ? (
          <button
            type="button"
            onClick={() => void sendWhatsApp()}
            className={`${buttonBase} w-full min-h-[52px] bg-success text-on-accent hover:opacity-90`}
          >
            <MessageCircle className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>
              {waMsgStatus
                ? t(`wa.msgStatus.${waMsgStatus}`)
                : t('billDone.sendWhatsAppTo', { name: customerLabel })}
            </span>
          </button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendWhatsApp();
            }}
            className="space-y-1.5"
          >
            <label htmlFor="bill-wa-number" className="block text-label text-ink">
              {t('billDone.waNumberLabel')}
            </label>
            <div className="flex gap-2">
              <div className="flex flex-1 items-center rounded-md border border-border bg-surface focus-within:border-accent">
                <span className="pl-3 text-body text-ink-2">+91</span>
                <input
                  id="bill-wa-number"
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  value={waNumber}
                  onChange={(e) => {
                    setWaNumber(e.target.value);
                    setWaNumberError(null);
                  }}
                  aria-invalid={waNumberError ? true : undefined}
                  aria-describedby="bill-wa-number-hint"
                  className="h-12 w-full min-w-0 rounded-md bg-transparent px-2 text-body text-ink tabular-nums outline-none"
                />
              </div>
              <button
                type="submit"
                className={`${buttonBase} shrink-0 bg-success text-on-accent hover:opacity-90`}
              >
                <MessageCircle className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('receipt.whatsapp')}</span>
              </button>
            </div>
            {waNumberError ? (
              <p role="alert" className="text-caption text-danger">
                {waNumberError}
              </p>
            ) : (
              <p id="bill-wa-number-hint" className="text-caption text-ink-2">
                {t('billDone.waNumberHint')}
              </p>
            )}
          </form>
        )}

        {waMsgStatus && (
          <div className="flex items-center justify-center gap-2 text-caption">
            <span
              className={`rounded-sm px-2 py-0.5 ${
                waMsgStatus === 'failed'
                  ? 'bg-danger-soft text-danger'
                  : waMsgStatus === 'delivered' || waMsgStatus === 'read'
                    ? 'bg-success-soft text-success'
                    : 'bg-accent-soft text-accent'
              }`}
              data-testid="wa-msg-status-chip"
            >
              {t(`wa.msgStatus.${waMsgStatus}`)}
            </span>
            {waMsgStatus === 'failed' && (
              <button
                type="button"
                onClick={() =>
                  shareBill({ model: receiptModel, customerPhone: customer?.phone ?? null })
                }
                className="text-accent underline"
              >
                {t('wa.sendManually')}
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => {
              markShared();
              void printReceipt(receiptModel, { paperWidth: business?.printerPaper ?? 58 });
            }}
            className={`${tileBase} border border-border bg-surface text-ink hover:bg-surface-2`}
          >
            <Printer className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('receipt.print')}</span>
          </button>
          <button
            type="button"
            onClick={() => void shareLink()}
            className={`${tileBase} border border-border bg-surface text-ink hover:bg-surface-2`}
          >
            {linkCopied ? (
              <Link2 className="h-5 w-5 text-success" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Share2 className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{linkCopied ? t('billDone.linkCopied') : t('billDone.share')}</span>
          </button>
          <button
            type="button"
            aria-expanded={qrDataUrl ? true : false}
            onClick={() => void toggleQr()}
            className={`${tileBase} border ${
              qrDataUrl
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-ink hover:bg-surface-2'
            }`}
          >
            <QrCode className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('billDone.qr')}</span>
          </button>
        </div>

        {shareError && (
          <div className="space-y-1">
            <p className="text-caption text-ink-2">{t('billDone.copyManually')}</p>
            <input
              readOnly
              value={shareError}
              onFocus={(e) => e.target.select()}
              aria-label={t('billDone.billLink')}
              className="w-full h-10 rounded-md border border-border bg-surface-2 px-2 text-caption text-ink"
            />
          </div>
        )}

        {qrDataUrl && (
          <div className="rounded-md border border-border bg-surface-2 p-4 text-center space-y-2">
            <img
              src={qrDataUrl}
              alt={t('billDone.qrAlt')}
              width={240}
              height={240}
              className="mx-auto h-56 w-56 rounded-sm bg-surface p-2"
            />
            <p className="text-label text-ink">{t('billDone.qrHint')}</p>
            {linkPending ? (
              <p className="inline-flex items-center gap-1.5 text-caption text-warning">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                {t('billDone.linkPending')}
              </p>
            ) : null}
          </div>
        )}
      </div>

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
