import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import {
  Minus,
  PackagePlus,
  PauseCircle,
  PlayCircle,
  Plus,
  ScanBarcode,
  Trash2,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import {
  DEFAULT_COIN_RULES,
  buildUpiUri,
  calculateBill,
  formatINR,
  hasPermission,
  normalizeIndianPhone,
  rupeesToPaise,
  suggestCashTendered,
  type CartLineInput,
  type PaymentEntryInput,
} from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { setBusy } from '../../lib/appBusy';
import { RecoveryBannerCard } from '../auth/RecoveryBannerCard';
import { PasskeyPromptCard } from '../auth/PasskeyPromptCard';
import { catalogRepo, type VariantWithProduct } from '../../data/repos/catalogRepo';
import { billRepo, type CompletedBillBundle } from '../../data/repos/billRepo';
import { customerRepo } from '../../data/repos/customerRepo';
import { whatsappRepo } from '../../data/repos/whatsappRepo';
import { BarcodeScannerModal, type ScanFeedback } from '../items/BarcodeScannerModal';
import { ProductSearchPicker } from './ProductSearchPicker';
import { BillDone } from './BillDone';
import { RecentBills } from './RecentBills';
import { SetupChecklist } from './SetupChecklist';
import { useScannerGun } from '../../device/scannerGun';
import { ProductThumbnail } from '../items/ProductThumbnail';
import type { LocalCustomer, LocalHeldBill } from '../../lib/db';
import { db } from '../../lib/db';

interface CartRow extends CartLineInput {
  onHand: number;
}

export function BillPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { session, organization, business, accessEvaluation } = useAuth();
  const isReadOnly = accessEvaluation.state === 'read_only';
  const [syncIssueAlert, setSyncIssueAlert] = useState(false);
  const [syncIssueDismissed, setSyncIssueDismissed] = useState(false);

  const [catalog, setCatalog] = useState<VariantWithProduct[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [heldBills, setHeldBills] = useState<LocalHeldBill[]>([]);
  const [cart, setCart] = useState<CartRow[]>([]);
  const [billDiscountRupees, setBillDiscountRupees] = useState('');
  const [quickCode, setQuickCode] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [showHeld, setShowHeld] = useState(false);

  const [step, setStep] = useState<'cart' | 'payment' | 'done'>('cart');

  // The cart lives in React state only, so a reload would lose it. Tell the update manager
  // not to swap versions under an unfinished bill; it applies the update the moment this
  // clears. 'done' is safe: the bill is already saved by then.
  const saleInProgress = cart.length > 0 || step === 'payment';
  useEffect(() => {
    setBusy('bill', saleInProgress);
    return () => setBusy('bill', false);
  }, [saleInProgress]);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [approverPin, setApproverPin] = useState('');
  const [approvedBy, setApprovedBy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastAddedNotice, setLastAddedNotice] = useState<{ name: string; price: string } | null>(
    null,
  );

  // Customer & Coins
  const [customerQuery, setCustomerQuery] = useState('');
  // The query the current results belong to, so "new customer" never flashes mid-search.
  const [searchedQuery, setSearchedQuery] = useState('');
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerWa, setNewCustomerWa] = useState(true);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [customerResults, setCustomerResults] = useState<
    Array<{ customer: LocalCustomer; coinBalance: number }>
  >([]);
  const [selectedCustomer, setSelectedCustomer] = useState<{
    customer: LocalCustomer;
    coinBalance: number;
  } | null>(null);
  const [redeemCoins, setRedeemCoins] = useState(0);

  // Payment state
  const [payMethod, setPayMethod] = useState<'cash' | 'upi' | 'credit' | 'split'>('cash');
  const [cashReceived, setCashReceived] = useState('');
  const [splitCash, setSplitCash] = useState('');
  const [upiQrDataUrl, setUpiQrDataUrl] = useState<string | null>(null);
  const [completedBundle, setCompletedBundle] = useState<CompletedBillBundle | null>(null);
  const [changeDuePaise, setChangeDuePaise] = useState(0);
  const [reopened, setReopened] = useState(false);

  // WhatsApp OTP state (coin redemption)
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpResendSec, setOtpResendSec] = useState(0);
  const [otpVerifiedToken, setOtpVerifiedToken] = useState<string | null>(null);

  const membership = useMemo(
    () =>
      session
        ? {
            role: session.role,
            active: true,
            permissions: session.permissions,
            maxDiscountPercent: session.maxDiscountPercent,
          }
        : {
            role: 'cashier' as const,
            active: false,
            permissions: {},
            maxDiscountPercent: 0,
          },
    [session],
  );

  const canViewCost = hasPermission(membership, 'can_view_cost_profit');
  const canEditProducts = hasPermission(membership, 'can_edit_products');

  const loadData = useCallback(async () => {
    if (!session) return;
    const [list, held] = await Promise.all([
      catalogRepo.listVariantsWithProducts(session.activeBusinessId, canViewCost),
      billRepo.listHeldBills(session.activeBusinessId),
    ]);
    setCatalog(list);
    setCatalogLoaded(true);
    setHeldBills(held);

    if (session.role === 'owner') {
      try {
        const [qCount, oldest] = await Promise.all([
          db.quarantine.count(),
          db.outbox.orderBy('createdAt').first(),
        ]);
        const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
        const stalePending =
          online && oldest ? Date.now() - Date.parse(oldest.createdAt) > 15 * 60_000 : false;
        setSyncIssueAlert(qCount > 0 || stalePending);
      } catch {
        setSyncIssueAlert(false);
      }
    }
  }, [session, canViewCost]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const billDiscountPaise = useMemo(() => {
    try {
      return billDiscountRupees.trim() ? rupeesToPaise(billDiscountRupees) : 0;
    } catch {
      return 0;
    }
  }, [billDiscountRupees]);

  const billCalc = useMemo(
    () =>
      calculateBill({
        lines: cart,
        billDiscountPaise,
        customerCoinBalance: selectedCustomer?.coinBalance ?? 0,
        requestedRedeemCoins: selectedCustomer ? redeemCoins : 0,
        coinRules: organization?.coinRules ?? DEFAULT_COIN_RULES,
        roundOffEnabled: business?.roundOffEnabled ?? true,
        membership,
      }),
    [cart, billDiscountPaise, selectedCustomer, redeemCoins, organization, business, membership],
  );

  useEffect(() => {
    if (!session || !customerQuery.trim() || selectedCustomer) {
      setCustomerResults([]);
      return;
    }
    void customerRepo.searchCustomers(session.orgId, customerQuery).then((res) => {
      setCustomerResults(res.slice(0, 5));
      setSearchedQuery(customerQuery);
    });
  }, [session, customerQuery, selectedCustomer]);

  useEffect(() => {
    if (step !== 'payment' || !business?.upiId || billCalc.totals.totalPaise <= 0) {
      setUpiQrDataUrl(null);
      return;
    }
    const amountPaise =
      payMethod === 'upi'
        ? billCalc.totals.totalPaise
        : payMethod === 'split'
          ? Math.max(0, billCalc.totals.totalPaise - (safePaise(splitCash) || 0))
          : 0;
    if (amountPaise <= 0) {
      setUpiQrDataUrl(null);
      return;
    }
    const uri = buildUpiUri({
      upiId: business.upiId,
      shopName: business.name,
      amountPaise,
      billNo: 'BILL',
    });
    void QRCode.toDataURL(uri, { width: 200, margin: 1 }).then(setUpiQrDataUrl);
  }, [step, payMethod, splitCash, business, billCalc.totals.totalPaise]);

  function safePaise(val: string): number {
    try {
      return val.trim() ? rupeesToPaise(val) : 0;
    } catch {
      return 0;
    }
  }

  const addVariantToCart = (item: VariantWithProduct) => {
    setError(null);
    setApprovedBy(null);
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.variantId === item.variant.id);
      if (idx >= 0) {
        const next = [...prev];
        const current = next[idx]!;
        next[idx] = { ...current, qty: current.qty + 1 };
        return next;
      }
      return [
        ...prev,
        {
          variantId: item.variant.id,
          name: item.product.name,
          barcode: item.variant.barcode,
          size: item.variant.attributes.size,
          color: item.variant.attributes.color,
          mrpPaise: item.variant.mrpPaise,
          unitPricePaise: item.variant.pricePaise,
          minPricePaise: item.variant.minPricePaise,
          costPaise: item.variant.costPaise,
          qty: 1,
          discountPaise: 0,
          onHand: item.onHand,
        },
      ];
    });
  };

  const handleBarcodeAdd = async (code: string): Promise<ScanFeedback> => {
    if (!session) return { status: 'not_found', code };
    try {
      const found = await catalogRepo.findVariantByBarcode(
        session.activeBusinessId,
        code,
        canViewCost,
      );
      if (!found) {
        setLastAddedNotice(null);
        setError(t('bill.errors.itemNotFound', { code }));
        return { status: 'not_found', code };
      }
      addVariantToCart(found);
      const price = formatINR(found.variant.pricePaise);
      setLastAddedNotice({ name: found.product.name, price });
      return {
        status: 'added',
        productName: found.product.name,
        detail: price,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'scan.error';
      setError(message);
      return { status: 'not_found', code: message };
    }
  };

  const startNewBill = useCallback(() => {
    setCompletedBundle(null);
    setSelectedCustomer(null);
    setRedeemCoins(0);
    setOtpVerifiedToken(null);
    setChangeDuePaise(0);
    setReopened(false);
    setLastAddedNotice(null);
    setError(null);
    setStep('cart');
  }, []);

  const openRecentBill = async (billId: string) => {
    const bundle = await billRepo.getBillBundle(billId);
    if (!bundle) return;
    setCompletedBundle(bundle);
    setChangeDuePaise(0);
    setReopened(true);
    setStep('done');
  };

  useScannerGun({
    enabled: !scannerOpen && !isReadOnly && (step === 'cart' || step === 'done'),
    onScan: (code) => {
      // Scanning on the "Bill saved" screen starts the next bill right away.
      if (step === 'done') startNewBill();
      void handleBarcodeAdd(code);
    },
  });

  const handleQuickCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = quickCode.trim();
    if (!code) return;
    setQuickCode('');
    void handleBarcodeAdd(code);
  };

  const updateQty = (variantId: string, delta: number) => {
    setApprovedBy(null);
    setCart((prev) =>
      prev
        .map((row) => (row.variantId === variantId ? { ...row, qty: row.qty + delta } : row))
        .filter((row) => row.qty > 0),
    );
  };

  useEffect(() => {
    if (otpResendSec <= 0) return;
    const t = setTimeout(() => setOtpResendSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [otpResendSec]);

  const startRedeemOtp = async () => {
    if (!session || !selectedCustomer) return;
    setOtpError(null);
    const lang = (['en', 'hi', 'bn', 'or'].includes(i18n.language) ? i18n.language : 'en') as
      'en' | 'hi' | 'bn' | 'or';
    const res = await whatsappRepo.requestOtp({
      orgId: session.orgId,
      businessId: session.activeBusinessId,
      purpose: 'coin_redeem',
      phone: selectedCustomer.customer.phone,
      lang,
    });
    if (res.fallback === 'manager_pin') {
      setOtpModalOpen(false);
      setError(t('wa.otpFallbackPin'));
      setApprovalOpen(true);
      return;
    }
    if (!res.sent) {
      setOtpError(res.error ?? t('wa.otpSendFailed'));
      return;
    }
    setOtpResendSec(60);
  };

  const handleProceedToPayment = () => {
    setError(null);
    if (cart.length === 0) return;
    if (
      redeemCoins > 0 &&
      business?.redeemVerification === 'whatsapp_otp' &&
      selectedCustomer &&
      !otpVerifiedToken
    ) {
      setOtpCode('');
      setOtpError(null);
      setOtpModalOpen(true);
      void startRedeemOtp();
      return;
    }
    if (billCalc.needsApproval && !approvedBy) {
      setApprovalOpen(true);
      return;
    }
    setCashReceived(String(billCalc.totals.totalPaise / 100));
    setStep('payment');
  };

  const handleVerifyRedeemOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !selectedCustomer) return;
    setOtpError(null);
    const res = await whatsappRepo.verifyOtp({
      orgId: session.orgId,
      purpose: 'coin_redeem',
      phone: selectedCustomer.customer.phone,
      code: otpCode.trim(),
    });
    if (!res.verified) {
      setOtpError(
        res.reason === 'locked'
          ? t('wa.otpLocked')
          : res.reason === 'expired'
            ? t('wa.otpExpired')
            : t('wa.otpInvalid'),
      );
      return;
    }
    setOtpVerifiedToken(res.redemptionToken ?? 'verified');
    setOtpModalOpen(false);
    if (billCalc.needsApproval && !approvedBy) {
      setApprovalOpen(true);
      return;
    }
    setCashReceived(String(billCalc.totals.totalPaise / 100));
    setStep('payment');
  };

  const handleVerifyApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    const approverId = await billRepo.verifyApproverPin(session.orgId, approverPin);
    if (!approverId) {
      setError(t('bill.errors.invalidApproverPin'));
      return;
    }
    setApprovedBy(approverId);
    setApprovalOpen(false);
    setApproverPin('');
    setCashReceived(String(billCalc.totals.totalPaise / 100));
    setStep('payment');
  };

  const handleHoldBill = async () => {
    if (!session || cart.length === 0) return;
    try {
      await billRepo.holdBill({
        businessId: session.activeBusinessId,
        label: `${cart[0]?.name ?? 'Bill'} (${cart.length})`,
        customerId: null,
        items: cart.map((c) => ({
          variantId: c.variantId,
          qty: c.qty,
          discountPaise: c.discountPaise,
        })),
        billDiscountPaise,
      });
      setCart([]);
      setBillDiscountRupees('');
      await loadData();
    } catch (err) {
      setError(t(err instanceof Error ? err.message : 'bill.errors.maxHeldReached'));
    }
  };

  const handleResumeHeld = async (held: LocalHeldBill) => {
    const restored: CartRow[] = [];
    for (const item of held.items) {
      const match = catalog.find((c) => c.variant.id === item.variantId);
      if (match) {
        restored.push({
          variantId: match.variant.id,
          name: match.product.name,
          barcode: match.variant.barcode,
          size: match.variant.attributes.size,
          color: match.variant.attributes.color,
          mrpPaise: match.variant.mrpPaise,
          unitPricePaise: match.variant.pricePaise,
          minPricePaise: match.variant.minPricePaise,
          costPaise: match.variant.costPaise,
          qty: item.qty,
          discountPaise: item.discountPaise,
          onHand: match.onHand,
        });
      }
    }
    setCart(restored);
    setBillDiscountRupees(held.billDiscountPaise > 0 ? String(held.billDiscountPaise / 100) : '');
    await billRepo.removeHeldBill(held.id);
    setShowHeld(false);
    await loadData();
  };

  const handleCompleteSale = async () => {
    if (!session || !business) return;
    if (isReadOnly) {
      setError(t('access.readOnlyActionBlocked'));
      return;
    }
    setError(null);

    const total = billCalc.totals.totalPaise;
    if (payMethod === 'cash' && cashShortPaise > 0) {
      setError(
        t('bill.cashShort', { amount: formatINR(cashShortPaise, { locale: i18n.language }) }),
      );
      return;
    }
    let payments: PaymentEntryInput[] = [];

    if (payMethod === 'cash') {
      payments = [{ method: 'cash', amountPaise: total }];
    } else if (payMethod === 'upi') {
      payments = [{ method: 'upi', amountPaise: total }];
    } else if (payMethod === 'credit') {
      payments = [{ method: 'credit', amountPaise: total }];
    } else {
      const cashPart = Math.min(total, Math.max(0, safePaise(splitCash)));
      const upiPart = total - cashPart;
      payments = [
        { method: 'cash', amountPaise: cashPart },
        { method: 'upi', amountPaise: upiPart },
      ];
    }

    try {
      const bundle = await billRepo.completeBillAtomic({
        orgId: session.orgId,
        businessId: session.activeBusinessId,
        businessCode: business.code,
        userId: session.userId,
        customerId: selectedCustomer?.customer.id ?? null,
        billCalc,
        payments,
        approvedBy,
      });
      setCompletedBundle(bundle);
      setChangeDuePaise(payMethod === 'cash' ? cashChangePaise : 0);
      setReopened(false);
      setCart([]);
      setBillDiscountRupees('');
      setRedeemCoins(0);
      setApprovedBy(null);
      setLastAddedNotice(null);
      setStep('done');
      await loadData();
    } catch (err) {
      setError(t(err instanceof Error ? err.message : 'bill.errors.saveFailed'));
    }
  };

  const quickSellItems = catalog.filter((c) => c.product.quickSell);
  // An empty "cash received" box means the customer paid the exact amount.
  const cashGivenPaise = cashReceived.trim() ? safePaise(cashReceived) : billCalc.totals.totalPaise;
  const cashChangePaise = Math.max(0, cashGivenPaise - billCalc.totals.totalPaise);
  const cashShortPaise = Math.max(0, billCalc.totals.totalPaise - cashGivenPaise);

  if (step === 'done' && completedBundle && session) {
    return (
      <BillDone
        bundle={completedBundle}
        business={business}
        orgId={session.orgId}
        changeDuePaise={changeDuePaise}
        reopened={reopened}
        onNewBill={startNewBill}
      />
    );
  }

  if (step === 'payment') {
    return (
      <section className="mx-auto max-w-[1280px] space-y-4">
        <div className="rounded-md border border-border bg-surface p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-title text-ink">{t('bill.paymentTitle')}</h1>
            <span className="text-display text-ink tabular-nums">
              {formatINR(billCalc.totals.totalPaise, { locale: i18n.language })}
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-sm bg-danger-soft px-3 py-2 text-label text-danger"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-4 gap-2">
            {(['cash', 'upi', 'credit', 'split'] as const).map((m) => (
              <button
                key={m}
                type="button"
                disabled={m === 'credit' && !selectedCustomer}
                onClick={() => setPayMethod(m)}
                className={`rounded-md border min-h-touch px-2 text-caption font-medium disabled:opacity-40 ${
                  payMethod === m
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-ink'
                }`}
              >
                {t(`bill.methods.${m}`)}
              </button>
            ))}
          </div>

          {payMethod === 'cash' && (
            <div className="space-y-2">
              <label htmlFor="cash-received" className="block text-label text-ink">
                {t('bill.cashReceived')}
              </label>
              <input
                id="cash-received"
                type="text"
                inputMode="decimal"
                value={cashReceived}
                onChange={(e) => {
                  setCashReceived(e.target.value);
                  setError(null);
                }}
                onFocus={(e) => e.target.select()}
                aria-describedby="cash-change"
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
              />
              <div className="flex flex-wrap gap-2" role="group" aria-label={t('bill.quickCash')}>
                {suggestCashTendered(billCalc.totals.totalPaise).map((paise, idx) => {
                  const selected = cashGivenPaise === paise;
                  return (
                    <button
                      key={paise}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setCashReceived(String(paise / 100));
                        setError(null);
                      }}
                      className={`rounded-md border px-3 min-h-touch text-label tabular-nums ${
                        selected
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-border bg-surface text-ink hover:bg-surface-2'
                      }`}
                    >
                      {idx === 0
                        ? t('bill.exactCash')
                        : formatINR(paise, { locale: i18n.language })}
                    </button>
                  );
                })}
              </div>
              <p
                id="cash-change"
                aria-live="polite"
                className={`text-heading tabular-nums ${
                  cashShortPaise > 0
                    ? 'text-danger'
                    : cashChangePaise > 0
                      ? 'text-warning'
                      : 'text-ink-2'
                }`}
              >
                {cashShortPaise > 0
                  ? t('bill.cashShort', {
                      amount: formatINR(cashShortPaise, { locale: i18n.language }),
                    })
                  : t('bill.changeToReturn', {
                      amount: formatINR(cashChangePaise, { locale: i18n.language }),
                    })}
              </p>
            </div>
          )}

          {payMethod === 'split' && (
            <div className="space-y-2">
              <label htmlFor="split-cash" className="block text-label text-ink">
                {t('bill.splitCash')}
              </label>
              <input
                id="split-cash"
                type="text"
                inputMode="decimal"
                value={splitCash}
                onChange={(e) => setSplitCash(e.target.value)}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
              />
              <p className="text-label text-ink-2 tabular-nums">
                {t('bill.splitUpi', {
                  amount: formatINR(
                    Math.max(0, billCalc.totals.totalPaise - safePaise(splitCash)),
                    { locale: i18n.language },
                  ),
                })}
              </p>
            </div>
          )}

          {(payMethod === 'upi' || payMethod === 'split') && (
            <div className="rounded-md border border-border bg-surface-2 p-3 text-center space-y-2">
              {upiQrDataUrl && business?.upiId ? (
                <>
                  <img
                    src={upiQrDataUrl}
                    alt={t('bill.upiQrAlt')}
                    className="mx-auto h-48 w-48 rounded-sm bg-surface p-1.5"
                  />
                  <p className="text-heading text-ink tabular-nums">
                    {t('bill.upiScanToPay', {
                      amount: formatINR(
                        payMethod === 'upi'
                          ? billCalc.totals.totalPaise
                          : Math.max(0, billCalc.totals.totalPaise - safePaise(splitCash)),
                        { locale: i18n.language },
                      ),
                    })}
                  </p>
                  <p className="text-caption text-ink-2 break-all">{business.upiId}</p>
                </>
              ) : session?.role === 'owner' ? (
                <Link
                  to="/settings#set-upi"
                  className="inline-flex items-center justify-center rounded-md border border-accent-border bg-surface px-3 min-h-touch text-label font-medium text-accent"
                >
                  {t('bill.addUpiId')}
                </Link>
              ) : (
                <p className="text-label text-ink-2">{t('bill.noUpiId')}</p>
              )}
              <p className="text-caption text-ink-2">{t('bill.upiManualNote')}</p>
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStep('cart')}
              className="rounded-md border border-border bg-surface min-h-[56px] px-4 text-body text-ink"
            >
              {t('onboarding.back')}
            </button>
            <button
              type="button"
              disabled={payMethod === 'cash' && cashShortPaise > 0}
              onClick={() => void handleCompleteSale()}
              className="flex-1 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 min-h-[56px] px-4 text-body font-semibold text-on-accent"
            >
              {t('bill.confirmPayment')}
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-[1280px] space-y-3 pb-24">
      <RecoveryBannerCard />
      <PasskeyPromptCard />
      {session?.role === 'owner' && cart.length === 0 && (
        <SetupChecklist businessId={session.activeBusinessId} upiSet={Boolean(business?.upiId)} />
      )}
      {session?.role === 'owner' && syncIssueAlert && !syncIssueDismissed && (
        <div
          role="status"
          className="rounded-md border border-warning bg-warning-soft px-3 py-2.5 flex items-center justify-between gap-3"
        >
          <p className="text-label text-ink">
            {t('sync.stuckAlert')}{' '}
            <Link to="/sync" className="underline font-semibold text-accent">
              {t('settings.dataStatusTitle')}
            </Link>
          </p>
          <button
            type="button"
            onClick={() => setSyncIssueDismissed(true)}
            className="text-caption font-medium text-ink-2 px-2 py-1"
          >
            {t('common.close')}
          </button>
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-[56px] px-4 text-body font-semibold text-on-accent"
        >
          <ScanBarcode className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
          <span>{t('bill.scanItem')}</span>
        </button>

        {heldBills.length > 0 && (
          <button
            type="button"
            onClick={() => setShowHeld((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 min-h-[56px] text-label text-ink"
          >
            <PlayCircle className="h-5 w-5 text-accent" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('bill.heldCount', { count: heldBills.length })}</span>
          </button>
        )}
      </div>

      {session && (
        <ProductSearchPicker
          businessId={session.activeBusinessId}
          canViewCost={canViewCost}
          onOpenScanner={() => setScannerOpen(true)}
          onSelectVariant={(doc) => {
            addVariantToCart({
              variant: {
                id: doc.id,
                productId: doc.productId,
                businessId: doc.businessId,
                sku: doc.sku,
                barcode: doc.barcode,
                barcodeNorm: doc.barcodeNorm,
                attributes: { size: doc.size, color: doc.color },
                mrpPaise: doc.mrpPaise,
                pricePaise: doc.pricePaise,
                minPricePaise: doc.minPricePaise,
                costPaise: doc.costPaise,
                reorderLevel: 0,
                imageId: doc.imageId ?? null,
                active: doc.active,
                createdAt: '',
                updatedAt: '',
              },
              product: {
                id: doc.productId,
                businessId: doc.businessId,
                categoryId: doc.categoryId,
                name: doc.productName,
                brand: doc.brand,
                imageDataUrl: doc.imageDataUrl ?? null,
                imageId: doc.imageId ?? null,
                quickSell: Boolean(doc.quickSell),
                active: true,
                createdAt: '',
                updatedAt: '',
              },
              categoryName: doc.categoryName,
              onHand: doc.onHand,
            });
            setLastAddedNotice({
              name: doc.productName,
              price: formatINR(doc.pricePaise),
            });
          }}
        />
      )}

      <form onSubmit={handleQuickCodeSubmit} className="flex gap-2">
        <input
          type="text"
          aria-label={t('bill.barcodeInputLabel')}
          placeholder={t('bill.barcodeInputLabel')}
          value={quickCode}
          onChange={(e) => setQuickCode(e.target.value)}
          className="flex-1 h-12 rounded-md border border-border bg-surface px-3 text-body text-ink tabular-nums"
        />
        <button
          type="submit"
          className="rounded-md border border-border bg-surface px-4 min-h-touch text-label font-medium text-ink"
        >
          {t('bill.addCode')}
        </button>
      </form>

      {lastAddedNotice && !error && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-sm bg-success-soft px-3 py-2 text-label font-medium text-success"
        >
          <span>
            {t('scanner.addedToBill', {
              name: lastAddedNotice.name,
              price: lastAddedNotice.price,
            })}
          </span>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-1 rounded-md bg-accent hover:bg-accent-hover px-3 min-h-touch text-label font-semibold text-on-accent shrink-0"
          >
            <ScanBarcode className="h-4 w-4" aria-hidden="true" />
            <span>{t('scanner.scanNext')}</span>
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-sm bg-danger-soft px-3 py-2 text-label text-danger">
          {error}
        </div>
      )}

      {showHeld && heldBills.length > 0 && (
        <div className="rounded-md border border-border bg-surface p-3 space-y-2">
          <p className="text-label text-ink">{t('bill.heldBillsTitle')}</p>
          {heldBills.map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => void handleResumeHeld(h)}
              className="w-full text-left rounded-sm border border-border bg-surface-2 px-3 min-h-touch text-label text-ink"
            >
              {h.label}
            </button>
          ))}
        </div>
      )}

      {quickSellItems.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {quickSellItems.map((item) => (
            <button
              key={item.variant.id}
              type="button"
              onClick={() => addVariantToCart(item)}
              className="rounded-md border border-border bg-surface p-3 text-left min-h-[56px]"
            >
              <p className="text-label text-ink truncate">{item.product.name}</p>
              <p className="text-caption text-ink-2 tabular-nums">
                {formatINR(item.variant.pricePaise, { locale: i18n.language })}
              </p>
            </button>
          ))}
        </div>
      )}

      {cart.length === 0 ? (
        catalogLoaded && catalog.length === 0 ? (
          <div className="rounded-md border border-dashed border-border-strong bg-surface p-6 text-center space-y-3">
            <PackagePlus
              className="mx-auto h-8 w-8 text-ink-3"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="text-heading text-ink">{t('bill.noItemsTitle')}</p>
              <p className="text-label text-ink-2">
                {canEditProducts ? t('bill.noItemsHint') : t('bill.noItemsStaffHint')}
              </p>
            </div>
            {canEditProducts && (
              <Link
                to="/items/new"
                className="inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover px-4 min-h-touch text-label font-semibold text-on-accent"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{t('items.add')}</span>
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="rounded-md border border-border bg-surface p-6 text-center text-body text-ink-2">
              {t('bill.emptyCart')}
            </div>
            {session && (
              <RecentBills
                businessId={session.activeBusinessId}
                onOpen={(id) => void openRecentBill(id)}
              />
            )}
          </>
        )
      ) : (
        <div className="rounded-md border border-border bg-surface divide-y divide-border">
          {billCalc.lines.map((line, idx) => {
            const raw = cart[idx];
            const catItem = catalog.find((c) => c.variant.id === line.variantId);
            const outOfStock = (raw?.onHand ?? 0) < line.qty;
            return (
              <div key={line.variantId} className="p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <ProductThumbnail
                      imageId={catItem?.variant.imageId ?? catItem?.product.imageId}
                      legacyUrl={catItem?.product.imageDataUrl}
                      name={line.name}
                      size={40}
                    />
                    <div className="min-w-0">
                      <p className="text-body font-medium text-ink truncate">{line.name}</p>
                      <p className="text-caption text-ink-2">
                        {[line.size, line.color, line.barcode].filter(Boolean).join(' · ')}
                      </p>
                      {outOfStock && (
                        <p className="text-caption text-warning">{t('bill.lowStockWarning')}</p>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {line.mrpPaise > line.unitPricePaise && (
                      <p className="text-caption text-ink-3 line-through tabular-nums">
                        {formatINR(line.mrpPaise * line.qty, { locale: i18n.language })}
                      </p>
                    )}
                    <p className="text-body font-semibold text-ink tabular-nums">
                      {formatINR(line.calc.lineTotalPaise, { locale: i18n.language })}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={t('bill.decreaseQty')}
                      onClick={() => updateQty(line.variantId, -1)}
                      className="inline-flex items-center justify-center rounded-md border border-border bg-surface min-h-touch min-w-touch text-ink"
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span className="w-10 text-center text-body font-medium tabular-nums">
                      {line.qty}
                    </span>
                    <button
                      type="button"
                      aria-label={t('bill.increaseQty')}
                      onClick={() => updateQty(line.variantId, 1)}
                      className="inline-flex items-center justify-center rounded-md border border-border bg-surface min-h-touch min-w-touch text-ink"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <button
                    type="button"
                    aria-label={t('bill.removeLine')}
                    onClick={() => updateQty(line.variantId, -line.qty)}
                    className="inline-flex items-center justify-center rounded-md border border-border bg-surface min-h-touch min-w-touch text-danger"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}

          <div className="p-3 flex items-center justify-between gap-3">
            <label htmlFor="bill-discount" className="text-label text-ink">
              {t('bill.billDiscount')}
            </label>
            <input
              id="bill-discount"
              type="text"
              inputMode="decimal"
              value={billDiscountRupees}
              onChange={(e) => {
                setBillDiscountRupees(e.target.value);
                setApprovedBy(null);
              }}
              className="w-28 h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
            />
          </div>

          <div className="p-3 space-y-2">
            {selectedCustomer ? (
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-label text-ink">
                    {selectedCustomer.customer.name || selectedCustomer.customer.phone}
                  </p>
                  <p className="text-caption text-accent tabular-nums">
                    {t('customers.coinsCount', { count: selectedCustomer.coinBalance })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCustomer(null);
                    setRedeemCoins(0);
                  }}
                  className="rounded-sm border border-border px-2 h-8 text-caption text-ink-2"
                >
                  {t('bill.clearCustomer')}
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                <label htmlFor="bill-customer-lookup" className="block text-label text-ink">
                  {t('bill.customerLookup')}
                </label>
                <input
                  id="bill-customer-lookup"
                  type="text"
                  value={customerQuery}
                  onChange={(e) => setCustomerQuery(e.target.value)}
                  className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
                />
                {customerResults.length === 0 &&
                  searchedQuery === customerQuery &&
                  normalizeIndianPhone(customerQuery) && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!session || savingCustomer) return;
                        setSavingCustomer(true);
                        void customerRepo
                          .upsertCustomer({
                            orgId: session.orgId,
                            phone: customerQuery,
                            name: newCustomerName,
                            whatsappOk: newCustomerWa,
                          })
                          .then((customer) => {
                            setSelectedCustomer({ customer, coinBalance: 0 });
                            setCustomerQuery('');
                            setNewCustomerName('');
                          })
                          .catch(() => setError(t('customers.errors.invalidPhone')))
                          .finally(() => setSavingCustomer(false));
                      }}
                      className="rounded-md border border-accent-border bg-accent-soft p-3 space-y-2"
                    >
                      <p className="text-label font-medium text-ink tabular-nums">
                        {t('bill.newCustomerTitle', { phone: normalizeIndianPhone(customerQuery) })}
                      </p>
                      <label htmlFor="bill-new-customer-name" className="sr-only">
                        {t('customers.nameOptional')}
                      </label>
                      <input
                        id="bill-new-customer-name"
                        type="text"
                        value={newCustomerName}
                        onChange={(e) => setNewCustomerName(e.target.value)}
                        placeholder={t('customers.nameOptional')}
                        className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
                      />
                      <label className="flex items-center gap-3 min-h-touch cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newCustomerWa}
                          onChange={(e) => setNewCustomerWa(e.target.checked)}
                          className="h-5 w-5 accent-accent"
                        />
                        <span className="text-label text-ink">
                          {t('customers.whatsappConsent')}
                        </span>
                      </label>
                      <button
                        type="submit"
                        disabled={savingCustomer}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 min-h-touch px-3 text-label font-semibold text-on-accent"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        {t('bill.saveAndAddCustomer')}
                      </button>
                    </form>
                  )}
                {customerResults.length > 0 && (
                  <ul className="rounded-md border border-border bg-surface-2 divide-y divide-border">
                    {customerResults.map((res) => (
                      <li key={res.customer.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCustomer(res);
                            setCustomerQuery('');
                            setCustomerResults([]);
                          }}
                          className="w-full text-left px-3 py-2 text-label text-ink flex justify-between"
                        >
                          <span>{res.customer.name || res.customer.phone}</span>
                          <span className="text-accent tabular-nums">
                            {t('customers.coinsCount', { count: res.coinBalance })}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {selectedCustomer && billCalc.redeemableMaxCoins > 0 && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <label htmlFor="bill-redeem-coins" className="text-label text-ink">
                  {t('bill.redeemCoins', { max: billCalc.redeemableMaxCoins })}
                </label>
                <input
                  id="bill-redeem-coins"
                  type="number"
                  min={0}
                  max={billCalc.redeemableMaxCoins}
                  value={redeemCoins}
                  onChange={(e) => {
                    const raw = Number.parseInt(e.target.value || '0', 10) || 0;
                    setRedeemCoins(Math.max(0, Math.min(billCalc.redeemableMaxCoins, raw)));
                  }}
                  className="w-24 h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {cart.length > 0 && (
        <div className="rounded-md border border-border bg-surface p-3 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-caption text-ink-2">{t('bill.total')}</p>
              {billCalc.totals.roundOffPaise !== 0 && (
                <p className="text-caption text-ink-3 tabular-nums">
                  {t('bill.roundOff', {
                    amount: formatINR(billCalc.totals.roundOffPaise, { locale: i18n.language }),
                  })}
                </p>
              )}
            </div>
            <p className="text-display text-ink tabular-nums">
              {formatINR(billCalc.totals.totalPaise, { locale: i18n.language })}
            </p>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleHoldBill()}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-3 min-h-[56px] text-label text-ink"
            >
              <PauseCircle className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('bill.hold')}</span>
            </button>

            <button
              type="button"
              disabled={isReadOnly}
              onClick={handleProceedToPayment}
              className="flex-1 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 min-h-[56px] px-4 text-body font-semibold text-on-accent"
            >
              {t('bill.proceedPayment')}
            </button>
          </div>
        </div>
      )}

      {otpModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleVerifyRedeemOtp(e)}
            className="w-full max-w-sm rounded-lg bg-surface p-4 space-y-3 shadow-sheet"
          >
            <h2 className="text-heading text-ink">{t('wa.otpTitle')}</h2>
            <p className="text-label text-ink-2">{t('wa.otpHint')}</p>
            {otpError && (
              <div
                role="alert"
                className="rounded-sm bg-danger-soft px-3 py-2 text-caption text-danger"
              >
                {otpError}
              </div>
            )}
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              aria-label={t('wa.otpInputLabel')}
              placeholder="123456"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-center font-mono text-title tracking-widest text-ink"
            />
            <div className="flex items-center justify-between text-caption">
              <button
                type="button"
                disabled={otpResendSec > 0}
                onClick={() => void startRedeemOtp()}
                className="text-accent disabled:text-ink-2 min-h-touch"
              >
                {otpResendSec > 0 ? t('wa.resendIn', { sec: otpResendSec }) : t('wa.resendOtp')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOtpModalOpen(false);
                  setApprovalOpen(true);
                }}
                className="text-ink-2 underline min-h-touch"
              >
                {t('wa.usePinFallback')}
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOtpModalOpen(false)}
                className="flex-1 rounded-md border border-border bg-surface min-h-touch text-label text-ink"
              >
                {t('stock.cancel')}
              </button>
              <button
                type="submit"
                disabled={otpCode.length !== 6}
                className="flex-1 rounded-md bg-accent hover:bg-accent-hover min-h-touch text-label font-semibold text-on-accent disabled:opacity-50"
              >
                {t('wa.verifyOtp')}
              </button>
            </div>
          </form>
        </div>
      )}

      {approvalOpen && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleVerifyApproval(e)}
            className="w-full max-w-sm rounded-lg bg-surface p-4 space-y-3 shadow-sheet"
          >
            <h2 className="text-heading text-ink">{t('bill.approvalTitle')}</h2>
            <p className="text-label text-ink-2">{t('bill.approvalHint')}</p>
            <label htmlFor="approver-pin" className="block text-label text-ink">
              {t('bill.approverPin')}
            </label>
            <input
              id="approver-pin"
              type="password"
              inputMode="numeric"
              value={approverPin}
              onChange={(e) => setApproverPin(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setApprovalOpen(false)}
                className="flex-1 rounded-md border border-border bg-surface min-h-touch text-label text-ink"
              >
                {t('stock.cancel')}
              </button>
              <button
                type="submit"
                className="flex-1 rounded-md bg-accent hover:bg-accent-hover min-h-touch text-label font-semibold text-on-accent"
              >
                {t('bill.approve')}
              </button>
            </div>
          </form>
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        pauseAfterScan
        onScan={handleBarcodeAdd}
        onAddMissingItem={(code) => {
          setScannerOpen(false);
          navigate(`/items/new?barcode=${encodeURIComponent(code)}`);
        }}
        onClose={() => setScannerOpen(false)}
      />
    </section>
  );
}
