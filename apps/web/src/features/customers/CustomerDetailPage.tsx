import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Coins, MessageCircle, Trash2 } from 'lucide-react';
import { BRAND, formatINR, hasPermission, rupeesToPaise } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { customerRepo, type CustomerSummary } from '../../data/repos/customerRepo';
import { whatsappRepo, type WaMessageLogItem } from '../../data/repos/whatsappRepo';

export function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { session, business } = useAuth();

  const [summary, setSummary] = useState<CustomerSummary | null>(null);
  const [coinDelta, setCoinDelta] = useState('');
  const [coinNote, setCoinNote] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [waLogs, setWaLogs] = useState<WaMessageLogItem[]>([]);
  const [verifyOtpOpen, setVerifyOtpOpen] = useState(false);
  const [verifyCode, setVerifyCode] = useState('');
  const [reminderStatus, setReminderStatus] = useState<string | null>(null);
  const [purchasesShown, setPurchasesShown] = useState(20);

  const membership = session
    ? {
        role: session.role,
        active: true,
        permissions: session.permissions,
        maxDiscountPercent: session.maxDiscountPercent,
      }
    : null;
  const canAdjustCoins = hasPermission(membership, 'can_adjust_coins');
  const isOwner = session?.role === 'owner';

  const load = useCallback(async () => {
    if (!session || !id) return;
    const data = await customerRepo.getCustomerSummary(session.orgId, id);
    setSummary(data);
    if (data?.customer.phone) {
      const logs = await whatsappRepo.listMessageLogs(session.orgId, data.customer.phone);
      setWaLogs(logs);
    }
  }, [session, id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!summary) {
    return (
      <section className="mx-auto max-w-[900px]">
        <div className="rounded-md border border-border bg-surface p-4 text-body text-ink-2">
          {t('customers.empty')}
        </div>
      </section>
    );
  }

  const handleAdjustCoins = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !id) return;
    setError(null);
    const coins = Number.parseInt(coinDelta, 10);
    if (!Number.isSafeInteger(coins) || coins === 0 || !coinNote.trim()) {
      setError(t('customers.errors.reasonRequired'));
      return;
    }
    await customerRepo.adjustCoins({
      orgId: session.orgId,
      customerId: id,
      businessId: session.activeBusinessId,
      coins,
      note: coinNote,
      userId: session.userId,
    });
    setCoinDelta('');
    setCoinNote('');
    await load();
  };

  const handleCreditPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !id) return;
    setError(null);
    try {
      const paise = rupeesToPaise(payAmount);
      if (paise <= 0) return;
      await customerRepo.recordCreditPayment({
        orgId: session.orgId,
        customerId: id,
        businessId: session.activeBusinessId,
        amountPaise: paise,
        note: 'Udhaar payment',
        userId: session.userId,
      });
      setPayAmount('');
      await load();
    } catch {
      setError(t('items.errors.invalidAmount'));
    }
  };

  const handleUdhaarReminder = async () => {
    if (session && business) {
      const waView = await whatsappRepo.getSessionStatus(session.orgId);
      if (waView.status === 'connected' && waView.gatewayOnline) {
        const lang = (['en', 'hi', 'bn', 'or'].includes(i18n.language) ? i18n.language : 'en') as
          'en' | 'hi' | 'bn' | 'or';
        const weekKey = Math.floor(Date.now() / (7 * 86_400_000));
        const res = await whatsappRepo.queueOutboxMessage({
          orgId: session.orgId,
          businessId: business.id,
          toPhone: summary.customer.phone,
          kind: 'due_reminder',
          templateKey: 'due_reminder',
          params: {
            shopName: business.name,
            amount: formatINR(summary.creditDuePaise, { locale: lang }),
          },
          lang,
          dedupeKey: `due-${summary.customer.id}-${weekKey}`,
        });
        if (res.ok) {
          setReminderStatus(t('wa.msgStatus.queued'));
          return;
        }
      }
    }
    const digits = summary.customer.phone.replace(/\D/g, '');
    const msg = t('customers.udhaarReminderText', {
      shop: business?.name ?? BRAND.name,
      amount: formatINR(summary.creditDuePaise, { locale: i18n.language }),
    });
    window.open(
      `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer',
    );
  };

  const handleAnonymize = async () => {
    if (!session || !id) return;
    if (!window.confirm(t('customers.confirmDelete'))) return;
    await customerRepo.anonymizeCustomer(session.orgId, id, session.userId);
    navigate('/customers');
  };

  return (
    <section className="mx-auto max-w-[900px] space-y-4">
      <div className="rounded-md border border-border bg-surface p-4 space-y-2">
        <h1 className="text-title text-ink">{summary.customer.name || summary.customer.phone}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-label text-ink-2 tabular-nums">{summary.customer.phone}</p>
          {summary.customer.verifiedAt && (
            <span className="rounded-sm bg-success-soft px-2 py-0.5 text-caption text-success">
              {t('wa.verifiedBadge')}
            </span>
          )}
          <span className="rounded-sm bg-surface-2 px-2 py-0.5 text-caption text-ink-2">
            {summary.customer.whatsappOk ? t('wa.consentYes') : t('wa.consentNo')}
          </span>
          {!summary.customer.verifiedAt && summary.customer.whatsappOk && (
            <button
              type="button"
              onClick={async () => {
                if (!session) return;
                setError(null);
                const lang = (
                  ['en', 'hi', 'bn', 'or'].includes(i18n.language) ? i18n.language : 'en'
                ) as 'en' | 'hi' | 'bn' | 'or';
                const res = await whatsappRepo.requestOtp({
                  orgId: session.orgId,
                  businessId: session.activeBusinessId,
                  purpose: 'customer_verify',
                  phone: summary.customer.phone,
                  lang,
                });
                if (res.sent) {
                  setVerifyOtpOpen(true);
                } else {
                  setError(res.error ?? t('wa.otpSendFailed'));
                }
              }}
              className="rounded-sm border border-border px-2 py-0.5 text-caption text-accent"
            >
              {t('wa.verifyPhoneOtp')}
            </button>
          )}
        </div>
        {verifyOtpOpen && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!session) return;
              const res = await whatsappRepo.verifyOtp({
                orgId: session.orgId,
                purpose: 'customer_verify',
                phone: summary.customer.phone,
                code: verifyCode,
                customerId: summary.customer.id,
              });
              if (res.verified) {
                setVerifyOtpOpen(false);
                setVerifyCode('');
                await load();
              } else {
                setError(t('wa.otpInvalid'));
              }
            }}
            className="flex gap-2 pt-2"
          >
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="123456"
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="flex-1 h-10 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
            <button
              type="submit"
              className="rounded-md bg-accent hover:bg-accent-hover px-3 text-caption font-semibold text-on-accent"
            >
              {t('wa.verifyOtp')}
            </button>
          </form>
        )}

        <div className="grid grid-cols-2 gap-3 pt-2">
          <div className="rounded-md bg-accent-soft p-3">
            <p className="text-caption text-accent">{t('customers.coinBalance')}</p>
            <p className="text-heading text-accent tabular-nums">{summary.coinSummary.balance}</p>
            {summary.coinSummary.isOverdraft && (
              <p className="text-caption text-danger">{t('customers.overdraft')}</p>
            )}
          </div>

          <div className="rounded-md bg-surface-2 p-3">
            <p className="text-caption text-ink-2">{t('customers.creditDue')}</p>
            <p className="text-heading text-ink tabular-nums">
              {formatINR(summary.creditDuePaise, { locale: i18n.language })}
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-md border border-border bg-surface p-4 space-y-3">
        <h2 className="text-heading text-ink">{t('customers.purchasesTitle')}</h2>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            [
              t('customers.totalSpent'),
              formatINR(summary.stats.totalSpentPaise, { locale: i18n.language }),
            ],
            [t('customers.visits'), String(summary.stats.visits)],
            [
              t('customers.avgBill'),
              formatINR(summary.stats.avgBillPaise, { locale: i18n.language }),
            ],
            [
              t('customers.lastVisitLabel'),
              summary.stats.lastVisitAt
                ? new Intl.DateTimeFormat(`${i18n.language}-IN`, { dateStyle: 'medium' }).format(
                    new Date(summary.stats.lastVisitAt),
                  )
                : '—',
            ],
          ].map(([label, value]) => (
            <div key={label} className="rounded-md bg-surface-2 p-3">
              <dt className="text-caption text-ink-2">{label}</dt>
              <dd className="text-heading text-ink tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {(summary.stats.firstVisitAt || summary.topItems.length > 0) && (
          <p className="text-caption text-ink-2">
            {[
              summary.stats.firstVisitAt
                ? t('customers.since', {
                    date: new Intl.DateTimeFormat(`${i18n.language}-IN`, {
                      month: 'short',
                      year: 'numeric',
                    }).format(new Date(summary.stats.firstVisitAt)),
                  })
                : null,
              summary.topItems.length > 0
                ? t('customers.favourites', {
                    items: summary.topItems.map((i) => `${i.name} ×${i.qty}`).join(', '),
                  })
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
        {summary.purchases.length === 0 ? (
          <p className="text-label text-ink-2">{t('customers.noPurchases')}</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {summary.purchases
              .slice(0, purchasesShown)
              .map(({ bill, itemCount, returnedPaise }) => (
                <li key={bill.id}>
                  <Link
                    to={`/bills/${bill.id}`}
                    className="flex items-center gap-3 px-3 min-h-[56px] py-2 hover:bg-surface-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-label text-ink tabular-nums">
                        {new Intl.DateTimeFormat(`${i18n.language}-IN`, {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        }).format(new Date(bill.createdAt))}
                      </p>
                      <p className="truncate text-caption text-ink-2 tabular-nums">
                        {bill.billNo} · {t('bills.items', { count: itemCount })}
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
                      {bill.status === 'void' ? (
                        <p className="text-caption text-danger">{t('billDone.voided')}</p>
                      ) : returnedPaise > 0 ? (
                        <p className="text-caption text-warning tabular-nums">
                          {t('bills.returned', {
                            amount: formatINR(returnedPaise, { locale: i18n.language }),
                          })}
                        </p>
                      ) : null}
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
                  </Link>
                </li>
              ))}
          </ul>
        )}
        {summary.purchases.length > purchasesShown && (
          <button
            type="button"
            onClick={() => setPurchasesShown((n) => n + 20)}
            className="w-full rounded-md border border-border bg-surface min-h-touch text-label font-medium text-ink hover:bg-surface-2"
          >
            {t('bills.showMore')}
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-sm bg-danger-soft px-3 py-2 text-label text-danger">
          {error}
        </div>
      )}

      {summary.creditDuePaise > 0 && (
        <div className="rounded-md border border-border bg-surface p-4 space-y-3">
          <h2 className="text-heading text-ink">{t('customers.udhaarSection')}</h2>
          <form onSubmit={(e) => void handleCreditPayment(e)} className="flex gap-2">
            <input
              type="text"
              inputMode="decimal"
              aria-label={t('customers.payDuePlaceholder')}
              placeholder={t('customers.payDuePlaceholder')}
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="flex-1 h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
            />
            <button
              type="submit"
              className="rounded-md bg-accent hover:bg-accent-hover px-4 min-h-touch text-label font-semibold text-on-accent"
            >
              {t('customers.recordPayment')}
            </button>
          </form>

          {summary.customer.whatsappOk && (
            <button
              type="button"
              onClick={() => void handleUdhaarReminder()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-surface min-h-touch text-label text-ink"
            >
              <MessageCircle
                className="h-5 w-5 text-success"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>
                {reminderStatus
                  ? `${t('customers.sendReminder')} (${reminderStatus})`
                  : t('customers.sendReminder')}
              </span>
            </button>
          )}
        </div>
      )}

      {waLogs.length > 0 && (
        <div className="rounded-md border border-border bg-surface p-4 space-y-2">
          <h2 className="text-heading text-ink">{t('wa.messageHistory')}</h2>
          <ul className="divide-y divide-border">
            {waLogs.map((log) => (
              <li key={log.id} className="py-2 flex items-center justify-between text-caption">
                <span className="text-ink">{log.kind}</span>
                <span className="text-ink-2">{log.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {canAdjustCoins && (
        <form
          onSubmit={(e) => void handleAdjustCoins(e)}
          className="rounded-md border border-border bg-surface p-4 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Coins className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-heading text-ink">{t('customers.adjustCoins')}</h2>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              aria-label={t('customers.coinsDelta')}
              placeholder={t('customers.coinsDelta')}
              value={coinDelta}
              onChange={(e) => setCoinDelta(e.target.value)}
              className="h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
            />
            <input
              type="text"
              aria-label={t('stock.note')}
              placeholder={t('stock.note')}
              value={coinNote}
              onChange={(e) => setCoinNote(e.target.value)}
              className="h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-md border border-border bg-surface min-h-touch text-label font-medium text-ink"
          >
            {t('stock.apply')}
          </button>
        </form>
      )}

      {summary.coinHistory.length > 0 && (
        <div className="rounded-md border border-border bg-surface p-4 space-y-2">
          <h2 className="text-heading text-ink">{t('customers.coinActivity')}</h2>
          <ul className="divide-y divide-border">
            {summary.coinHistory.slice(0, 10).map((entry) => (
              <li key={entry.id} className="py-2 flex items-center justify-between text-label">
                <span className="text-ink-2">
                  {entry.type} {entry.note ? `· ${entry.note}` : ''}
                </span>
                <span
                  className={`font-semibold tabular-nums ${
                    entry.coins >= 0 ? 'text-success' : 'text-danger'
                  }`}
                >
                  {entry.coins >= 0 ? `+${entry.coins}` : entry.coins}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isOwner && (
        <button
          type="button"
          onClick={() => void handleAnonymize()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-danger bg-surface min-h-touch text-label font-medium text-danger"
        >
          <Trash2 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          <span>{t('customers.deleteData')}</span>
        </button>
      )}
    </section>
  );
}
