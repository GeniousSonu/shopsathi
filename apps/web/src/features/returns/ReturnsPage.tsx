import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeftRight,
  CheckCircle2,
  MessageCircle,
  Printer,
  RotateCcw,
  ScanBarcode,
  Search,
  XCircle,
} from 'lucide-react';
import {
  BRAND,
  RETURN_REASONS,
  calculateReturnPreview,
  formatINR,
  generateUuidV7,
  hasPermission,
  isOutsideReturnWindow,
  type ReturnReason,
} from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { returnRepo, type BillSearchBundle } from '../../data/repos/returnRepo';
import { billRepo } from '../../data/repos/billRepo';
import { db } from '../../lib/db';
import { useAction } from '../../hooks/useAction';
import { ActionButton } from '../../components/ActionButton';
import { BarcodeScannerModal } from '../items/BarcodeScannerModal';

export function ReturnsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { session, business, accessEvaluation } = useAuth();
  const isReadOnly = accessEvaluation.state === 'read_only';

  const [query, setQuery] = useState(
    () => new URLSearchParams(window.location.search).get('q') ?? '',
  );
  const [filter, setFilter] = useState<'all' | 'void' | 'has_returns'>('all');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [results, setResults] = useState<BillSearchBundle[]>([]);
  const [selected, setSelected] = useState<BillSearchBundle | null>(null);

  // Per-item return selection
  const [qtyByItem, setQtyByItem] = useState<Record<string, number>>({});
  const [damagedByItem, setDamagedByItem] = useState<Record<string, boolean>>({});
  const [refundMethod, setRefundMethod] = useState<'cash' | 'upi' | 'coins' | 'credit'>('cash');
  const [reasonKey, setReasonKey] = useState<ReturnReason>('wrong_size');
  const [reasonNote, setReasonNote] = useState('');
  const [earnedOnSelected, setEarnedOnSelected] = useState(0);
  const [redeemedOnSelected, setRedeemedOnSelected] = useState(0);
  const [pendingReturnId, setPendingReturnId] = useState<string>(() => generateUuidV7());

  // Approval dialog for cashiers / outside-window returns
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [approverPin, setApproverPin] = useState('');
  const [approvalError, setApprovalError] = useState<string | null>(null);

  // Saved return confirmation screen
  const [savedSummary, setSavedSummary] = useState<{
    billNo: string;
    refundPaise: number;
    refundMethod: string;
    customerPhone?: string;
  } | null>(null);
  const [voidSuccessMsg, setVoidSuccessMsg] = useState<string | null>(null);

  const membership = session
    ? {
        role: session.role,
        active: true,
        permissions: session.permissions,
        maxDiscountPercent: session.maxDiscountPercent,
      }
    : null;
  const canReturn = !isReadOnly && hasPermission(membership, 'can_return');
  const canVoid = !isReadOnly && hasPermission(membership, 'can_void_bill');

  const load = useCallback(async () => {
    if (!session) return;
    const list = await returnRepo.searchBills(session.activeBusinessId, query, filter);
    setResults(list);
  }, [session, query, filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectBill = async (bundle: BillSearchBundle) => {
    setSelected(bundle);
    setSavedSummary(null);
    setVoidSuccessMsg(null);
    setPendingReturnId(generateUuidV7());

    const initQty: Record<string, number> = {};
    const initDamaged: Record<string, boolean> = {};
    for (const item of bundle.items) {
      const returned = bundle.alreadyReturnedByItemId[item.id] ?? 0;
      const remaining = Math.max(0, item.qty - returned);
      initQty[item.id] = remaining > 0 ? remaining : 0;
      initDamaged[item.id] = false;
    }
    setQtyByItem(initQty);
    setDamagedByItem(initDamaged);

    const coins = await db.coinLedger.where('billId').equals(bundle.bill.id).toArray();
    setEarnedOnSelected(coins.filter((c) => c.type === 'earn').reduce((s, c) => s + c.coins, 0));
    setRedeemedOnSelected(
      Math.abs(coins.filter((c) => c.type === 'redeem').reduce((s, c) => s + c.coins, 0)),
    );
  };

  const preview = useMemo(() => {
    if (!selected) return null;
    return calculateReturnPreview({
      billSubtotalAfterLineDiscountsPaise: Math.max(
        0,
        selected.bill.subtotalPaise - selected.bill.itemDiscountPaise,
      ),
      billDiscountPaise: selected.bill.billDiscountPaise,
      coinDiscountPaise: selected.bill.coinDiscountPaise,
      billTotalPaise: selected.bill.totalPaise,
      earnedCoinsOnBill: earnedOnSelected,
      redeemedCoinsOnBill: redeemedOnSelected,
      lines: selected.items.map((i) => ({
        billItemId: i.id,
        variantId: i.variantId,
        soldQty: i.qty,
        alreadyReturnedQty: selected.alreadyReturnedByItemId[i.id] ?? 0,
        lineTotalPaise: i.lineTotalPaise,
      })),
      requests: selected.items.map((i) => ({
        billItemId: i.id,
        returnQty: qtyByItem[i.id] ?? 0,
      })),
    });
  }, [selected, qtyByItem, earnedOnSelected, redeemedOnSelected]);

  const outsideWindow = selected
    ? isOutsideReturnWindow(selected.bill.createdAt, Date.now(), 30)
    : false;
  const needsManagerApproval = Boolean(selected) && (session?.role === 'cashier' || outsideWindow);

  const executeReturn = async (approvedByUserId: string | null) => {
    if (!session || !selected || !preview) return;
    const chosen = selected.items
      .filter((i) => (qtyByItem[i.id] ?? 0) > 0)
      .map((i) => {
        const damaged = Boolean(damagedByItem[i.id]);
        return {
          billItemId: i.id,
          variantId: i.variantId,
          qty: qtyByItem[i.id] ?? 0,
          refundPaise: preview.lineRefundsPaise[i.id] ?? 0,
          restock: !damaged,
          damaged,
        };
      });

    const reasonText = reasonNote.trim()
      ? `${t(`returns.reasons.${reasonKey}`)}: ${reasonNote.trim()}`
      : t(`returns.reasons.${reasonKey}`);

    const saved = await returnRepo.processReturn({
      id: pendingReturnId,
      orgId: session.orgId,
      businessId: session.activeBusinessId,
      billId: selected.bill.id,
      items: chosen,
      refundMethod,
      reason: reasonText,
      approvedBy: approvedByUserId,
      userId: session.userId,
    });

    setSavedSummary({
      billNo: selected.bill.billNo,
      refundPaise: saved.refundPaise,
      refundMethod: saved.refundMethod,
      customerPhone: selected.customerPhone,
    });
    setSelected(null);
    await load();
  };

  const returnAction = useAction(async () => {
    if (!session || !selected) return;
    if (needsManagerApproval) {
      setApprovalError(null);
      setApproverPin('');
      setApprovalOpen(true);
      return;
    }
    try {
      await executeReturn(session.userId);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'returns.errors.unexpected';
      returnAction.setError(message);
    }
  });

  const approveAndReturnAction = useAction(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    const approver = await billRepo.verifyApproverPin(session.orgId, approverPin);
    if (!approver) {
      setApprovalError(t('bill.errors.invalidApproverPin'));
      return;
    }
    setApprovalOpen(false);
    try {
      await executeReturn(approver);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'returns.errors.unexpected';
      approveAndReturnAction.setError(message);
    }
  });

  const voidAction = useAction(async () => {
    if (!session || !selected) return;
    if (!window.confirm(t('returns.confirmVoid'))) return;
    const reasonText = reasonNote.trim()
      ? `${t(`returns.reasons.${reasonKey}`)}: ${reasonNote.trim()}`
      : t(`returns.reasons.${reasonKey}`);
    try {
      await returnRepo.voidBill({
        orgId: session.orgId,
        businessId: session.activeBusinessId,
        billId: selected.bill.id,
        reason: reasonText,
        userId: session.userId,
      });
      setVoidSuccessMsg(t('returns.voidDone'));
      setSelected(null);
      await load();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'returns.errors.unexpected';
      voidAction.setError(message);
    }
  });

  const selectedQtyTotal = selected
    ? selected.items.reduce((s, i) => s + (qtyByItem[i.id] ?? 0), 0)
    : 0;
  const activeError = returnAction.error ?? voidAction.error ?? approveAndReturnAction.error;

  return (
    <section className="mx-auto max-w-[900px] space-y-4">
      <h1 className="text-title text-ink">{t('returns.title')}</h1>

      <div className="flex gap-2">
        <div className="relative flex-1">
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
        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          aria-label={t('bill.scanItem')}
          className="inline-flex items-center justify-center rounded-md border border-border bg-surface px-3 min-h-touch text-ink"
        >
          <ScanBarcode className="h-5 w-5 text-accent" aria-hidden="true" />
        </button>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(['all', 'has_returns', 'void'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-label font-medium ${
              filter === f
                ? 'border-accent-border bg-accent-soft text-accent'
                : 'border-border bg-surface text-ink-2'
            }`}
          >
            {t(`returns.filters.${f}`)}
          </button>
        ))}
      </div>

      {activeError && (
        <div role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-label text-danger">
          {activeError.message}
          {activeError.code && (
            <span className="ml-2 font-code text-caption">({activeError.code})</span>
          )}
        </div>
      )}

      {voidSuccessMsg && (
        <div role="status" className="rounded-md bg-success-soft px-3 py-2 text-label text-success">
          {voidSuccessMsg}
        </div>
      )}

      {savedSummary && (
        <div className="rounded-md border border-success bg-surface p-5 space-y-4">
          <div className="flex items-center gap-2 text-success">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            <h2 className="text-heading">{t('returns.savedTitle')}</h2>
          </div>
          <p className="text-body text-ink tabular-nums">
            {t('returns.savedSummary', {
              billNo: savedSummary.billNo,
              amount: formatINR(savedSummary.refundPaise, { locale: i18n.language }),
              method: savedSummary.refundMethod,
            })}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-md border border-border bg-surface-2 px-4 min-h-touch text-label font-medium text-ink"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>{t('bill.printReceipt')}</span>
            </button>
            {savedSummary.customerPhone && (
              <a
                href={`https://wa.me/91${savedSummary.customerPhone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
                  `${business?.name ?? BRAND.name}: Return credit note for Bill ${savedSummary.billNo} — ${formatINR(savedSummary.refundPaise)} (${savedSummary.refundMethod})`,
                )}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-md border border-border bg-surface-2 px-4 min-h-touch text-label font-medium text-ink"
              >
                <MessageCircle className="h-4 w-4 text-success" aria-hidden="true" />
                <span>{t('bill.sendWhatsapp')}</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setSavedSummary(null)}
              className="inline-flex items-center rounded-md bg-accent px-4 min-h-touch text-label font-semibold text-on-accent"
            >
              {t('scanner.done')}
            </button>
          </div>
        </div>
      )}

      {selected ? (
        <div className="rounded-md border border-border bg-surface p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-heading text-ink font-code">{selected.bill.billNo}</h2>
              <p className="text-label text-ink-2 tabular-nums">
                {formatINR(selected.bill.totalPaise, { locale: i18n.language })} ·{' '}
                {selected.bill.status}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-label text-ink-2 underline min-h-touch px-2"
            >
              {t('onboarding.back')}
            </button>
          </div>

          <ul className="divide-y divide-border rounded-md border border-border">
            {selected.items.map((item) => {
              const returned = selected.alreadyReturnedByItemId[item.id] ?? 0;
              const remaining = Math.max(0, item.qty - returned);
              const qty = qtyByItem[item.id] ?? 0;
              const isDamaged = Boolean(damagedByItem[item.id]);

              return (
                <li key={item.id} className="p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-body font-medium text-ink truncate">{item.nameSnapshot}</p>
                      <p className="text-caption text-ink-2 tabular-nums">
                        {t('returns.soldAndReturned', { sold: item.qty, returned })} ·{' '}
                        {formatINR(item.lineTotalPaise, { locale: i18n.language })}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <label className="text-caption text-ink-2" htmlFor={`ret-qty-${item.id}`}>
                        {t('returns.qtyLabel')}
                      </label>
                      <input
                        id={`ret-qty-${item.id}`}
                        type="number"
                        min={0}
                        max={remaining}
                        value={qty}
                        onChange={(e) => {
                          const v = Math.max(
                            0,
                            Math.min(remaining, Number.parseInt(e.target.value || '0', 10) || 0),
                          );
                          setQtyByItem((prev) => ({ ...prev, [item.id]: v }));
                        }}
                        className="w-16 h-10 rounded-md border border-border px-2 text-center text-body tabular-nums"
                      />
                    </div>
                  </div>
                  {qty > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setDamagedByItem((prev) => ({ ...prev, [item.id]: !isDamaged }))
                        }
                        className={`rounded-md border px-3 py-1 text-caption font-medium ${
                          isDamaged
                            ? 'border-warning/40 bg-warning-soft text-warning'
                            : 'border-border bg-surface-2 text-ink'
                        }`}
                      >
                        {isDamaged ? t('returns.damagedItem') : t('returns.restockItem')}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ret-method" className="block text-label text-ink mb-1">
                {t('returns.refundMethod')}
              </label>
              <select
                id="ret-method"
                value={refundMethod}
                onChange={(e) =>
                  setRefundMethod(e.target.value as 'cash' | 'upi' | 'coins' | 'credit')
                }
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
              >
                <option value="cash">{t('bill.cash')}</option>
                <option value="upi">{t('bill.upi')}</option>
                <option value="coins">{t('returns.refundCoins')}</option>
                <option value="credit">{t('bill.credit')}</option>
              </select>
            </div>
            <div>
              <label htmlFor="ret-reason-select" className="block text-label text-ink mb-1">
                {t('returns.reason')}
              </label>
              <select
                id="ret-reason-select"
                value={reasonKey}
                onChange={(e) => setReasonKey(e.target.value as ReturnReason)}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
              >
                {RETURN_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {t(`returns.reasons.${r}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ret-reason-note" className="block text-label text-ink mb-1">
              {t('returns.noteLabel')}
            </label>
            <input
              id="ret-reason-note"
              type="text"
              value={reasonNote}
              onChange={(e) => setReasonNote(e.target.value)}
              className="w-full h-11 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
          </div>

          {preview && (
            <div className="rounded-md bg-surface-2 p-3 text-label space-y-1">
              <div className="flex justify-between">
                <span className="text-ink-2">{t('returns.refundTotal')}</span>
                <span className="font-semibold text-ink tabular-nums">
                  {formatINR(preview.refundPaise, { locale: i18n.language })}
                </span>
              </div>
              {preview.earnedCoinsReversed > 0 && (
                <div className="flex justify-between text-caption text-ink-2">
                  <span>{t('returns.coinsReversed')}</span>
                  <span className="tabular-nums">-{preview.earnedCoinsReversed}</span>
                </div>
              )}
              {preview.redeemedCoinsRestored > 0 && (
                <div className="flex justify-between text-caption text-ink-2">
                  <span>{t('returns.coinsRestored')}</span>
                  <span className="tabular-nums">+{preview.redeemedCoinsRestored}</span>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {canReturn && selected.bill.status !== 'void' && (
              <ActionButton
                pending={returnAction.pending}
                disabled={selectedQtyTotal === 0}
                disabledReason={selectedQtyTotal === 0 ? t('returns.errors.noItems') : null}
                onClick={() => void returnAction.run()}
                className="flex-1"
              >
                <RotateCcw className="h-5 w-5" aria-hidden="true" />
                <span>{t('returns.processReturn')}</span>
              </ActionButton>
            )}
            {canReturn && selected.bill.status !== 'void' && preview && preview.refundPaise > 0 && (
              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/bill?exchangeFrom=${encodeURIComponent(selected.bill.id)}&exchangeCreditPaise=${preview.refundPaise}`,
                  )
                }
                className="inline-flex items-center gap-2 rounded-md border border-border bg-surface-2 px-4 min-h-touch text-label font-medium text-ink"
              >
                <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                <span>{t('returns.exchange')}</span>
              </button>
            )}
            {canVoid && selected.bill.status !== 'void' && selected.returns.length === 0 && (
              <ActionButton
                variant="danger"
                pending={voidAction.pending}
                onClick={() => void voidAction.run()}
              >
                <XCircle className="h-5 w-5" aria-hidden="true" />
                <span>{t('returns.voidBill')}</span>
              </ActionButton>
            )}
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface">
          {results.length === 0 ? (
            <li className="p-4 text-center text-body text-ink-2">{t('returns.empty')}</li>
          ) : (
            results.map((bundle) => (
              <li key={bundle.bill.id}>
                <button
                  type="button"
                  onClick={() => void selectBill(bundle)}
                  className="w-full p-3 flex items-center justify-between gap-2 text-left hover:bg-surface-2 min-h-[56px]"
                >
                  <div>
                    <p className="text-body font-semibold text-ink font-code">
                      {bundle.bill.billNo}
                    </p>
                    <p className="text-caption text-ink-2">
                      {new Intl.DateTimeFormat(i18n.language, {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      }).format(new Date(bundle.bill.createdAt))}
                      {bundle.customerPhone ? ` · ${bundle.customerPhone}` : ''}
                      {bundle.returns.length > 0
                        ? ` · ${t('returns.hasReturnsBadge', { count: bundle.returns.length })}`
                        : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-body font-semibold text-ink tabular-nums">
                      {formatINR(bundle.bill.totalPaise, { locale: i18n.language })}
                    </p>
                    {bundle.bill.status === 'void' && (
                      <span className="text-caption font-semibold text-danger">VOID</span>
                    )}
                  </div>
                </button>
              </li>
            ))
          )}
        </ul>
      )}

      {approvalOpen && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void approveAndReturnAction.run(e)}
            className="w-full max-w-sm rounded-lg bg-surface p-5 space-y-3 shadow-sheet"
          >
            <h2 className="text-heading text-ink">{t('bill.approvalTitle')}</h2>
            <p className="text-label text-ink-2">{t('returns.approvalHint')}</p>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={approverPin}
              onChange={(e) => setApproverPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder={t('bill.approverPin')}
              className="w-full h-12 rounded-md border border-border px-3 text-body font-code text-ink"
              autoFocus
            />
            {approvalError && <p className="text-caption text-danger">{approvalError}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setApprovalOpen(false)}
                className="flex-1 rounded-md border border-border min-h-touch text-label text-ink"
              >
                {t('stock.cancel')}
              </button>
              <ActionButton
                type="submit"
                pending={approveAndReturnAction.pending}
                className="flex-1"
              >
                {t('bill.approve')}
              </ActionButton>
            </div>
          </form>
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        onScan={(code) => {
          setQuery(code);
          return { status: 'captured', code };
        }}
        onClose={() => setScannerOpen(false)}
      />
    </section>
  );
}
