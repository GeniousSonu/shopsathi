import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, ChevronRight, Download, ScanBarcode, ShieldCheck, Trash2 } from 'lucide-react';
import { BRAND } from '@tillivo/shared';
import { authRepo } from '../../data/repos/authRepo';
import { imageRepo } from '../../data/repos/imageRepo';
import { vocabRepo } from '../../data/repos/vocabRepo';
import { useAuth } from '../auth/AuthContext';
import { businessRepo } from '../../data/repos/businessRepo';
import { db } from '../../lib/db';
import { WhatsAppSettingsCard } from './WhatsAppSettingsCard';
import { InstallAppCard } from './InstallAppCard';
import { AppUpdateCard } from './AppUpdateCard';
import { BarcodeScannerModal } from '../items/BarcodeScannerModal';

export function SettingsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { session, business, accessEvaluation, supportContact, refreshSession } = useAuth();
  const [scannerTestOpen, setScannerTestOpen] = useState(false);
  const [scannerTestResult, setScannerTestResult] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [storageStats, setStorageStats] = useState<{
    usedBytes: number;
    quotaBytes: number;
    percent: number;
    nearLimit: boolean;
    full: boolean;
  } | null>(null);
  const [staffSessionDays, setStaffSessionDays] = useState<7 | 15>(() =>
    localStorage.getItem('tillivo.staffSessionDays') === '15' ? 15 : 7,
  );
  const [allowStaffPasskeys, setAllowStaffPasskeys] = useState<boolean>(
    () => localStorage.getItem('tillivo.allowStaffPasskeys') !== 'false',
  );

  useEffect(() => {
    if (session?.role === 'owner') {
      void imageRepo.getStorageQuotaStatus().then(setStorageStats);
    }
  }, [session?.role]);

  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [upiId, setUpiId] = useState('');
  const [labelEnabled, setLabelEnabled] = useState(
    () =>
      typeof window === 'undefined' ||
      localStorage.getItem('tillivo.labelReader.enabled') !== 'false',
  );
  const [labelMultiLang, setLabelMultiLang] = useState(
    () =>
      typeof window !== 'undefined' &&
      localStorage.getItem('tillivo.labelReader.multiLang') === 'true',
  );
  const [vocabResetDone, setVocabResetDone] = useState(false);
  const [gstin, setGstin] = useState('');
  const [footer, setFooter] = useState('');
  const [paper, setPaper] = useState<58 | 80>(58);
  const [saved, setSaved] = useState(false);

  // Deep links like /settings#set-upi (from the setup checklist) jump to that field.
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash || !business) return;
    const el = document.getElementById(hash.slice(1));
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
  }, [hash, business]);

  useEffect(() => {
    if (!business) return;
    setAddress(business.address);
    setPhone(business.phone);
    setUpiId(business.upiId ?? '');
    setGstin(business.gstin ?? '');
    setFooter(business.receiptFooter);
    setPaper(business.printerPaper);
  }, [business]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business) return;
    await businessRepo.updateBusinessSettings(business.id, {
      address,
      phone,
      upiId: upiId.trim() || null,
      gstin: gstin.trim() || null,
      receiptFooter: footer,
      printerPaper: paper,
    });
    await refreshSession();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleExportJson = async () => {
    const [products, variants, bills, customers, coinLedger] = await Promise.all([
      db.products.toArray(),
      db.variants.toArray(),
      db.bills.toArray(),
      db.customers.toArray(),
      db.coinLedger.toArray(),
    ]);
    const payload = JSON.stringify({ products, variants, bills, customers, coinLedger }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${BRAND.slug}-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="mx-auto max-w-[900px] space-y-4">
      <h1 className="text-title text-ink">{t('more.settings')}</h1>

      <InstallAppCard />
      <AppUpdateCard />

      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-md border border-border bg-surface p-4 space-y-3"
      >
        <div>
          <label htmlFor="set-address" className="block text-label text-ink mb-1">
            {t('settings.address')}
          </label>
          <input
            id="set-address"
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="set-phone" className="block text-label text-ink mb-1">
              {t('settings.phone')}
            </label>
            <input
              id="set-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
          </div>
          <div>
            <label htmlFor="set-upi" className="block text-label text-ink mb-1">
              UPI ID
            </label>
            <input
              id="set-upi"
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder={t('onboarding.upiPlaceholder')}
              aria-describedby="set-upi-hint"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
            <p id="set-upi-hint" className="mt-1 text-caption text-ink-2">
              {t('onboarding.step3Hint')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="set-gstin" className="block text-label text-ink mb-1">
              {t('settings.gstin')}
            </label>
            <input
              id="set-gstin"
              type="text"
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
          </div>
          <div>
            <label htmlFor="set-paper" className="block text-label text-ink mb-1">
              {t('settings.printerPaper')}
            </label>
            <select
              id="set-paper"
              value={paper}
              onChange={(e) => setPaper(Number(e.target.value) === 80 ? 80 : 58)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            >
              <option value={58}>58mm</option>
              <option value={80}>80mm</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="set-footer" className="block text-label text-ink mb-1">
            {t('settings.receiptFooter')}
          </label>
          <input
            id="set-footer"
            type="text"
            value={footer}
            onChange={(e) => setFooter(e.target.value)}
            className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
          />
        </div>

        <button
          type="submit"
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-touch text-body font-semibold text-on-accent"
        >
          <Check className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          <span>{saved ? t('settings.saved') : t('settings.save')}</span>
        </button>
      </form>

      <div className="rounded-md border border-border bg-surface p-4 space-y-3">
        <button
          type="button"
          onClick={() => void handleExportJson()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-surface min-h-touch text-label text-ink"
        >
          <Download className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
          <span>{t('settings.exportBackup')}</span>
        </button>

        <p className="text-caption text-ink-2">{t('settings.privacyNotice')}</p>
      </div>

      <div className="rounded-md border border-border bg-surface p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-heading text-ink flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-accent" aria-hidden="true" />
            <span>{t('settings.accountPlanTitle')}</span>
          </h2>
          <span
            className={`rounded-full px-2.5 py-0.5 text-caption font-semibold ${
              accessEvaluation.state === 'read_only'
                ? 'bg-danger-soft text-danger'
                : accessEvaluation.state === 'grace'
                  ? 'bg-warning-soft text-warning'
                  : 'bg-success-soft text-success'
            }`}
          >
            {accessEvaluation.state === 'read_only'
              ? t('settings.planEnded')
              : accessEvaluation.daysLeft === null
                ? t('settings.planActive')
                : t('settings.planTrial', { days: accessEvaluation.daysLeft })}
          </span>
        </div>
        <p className="text-caption text-ink-2">
          {t('settings.supportLabel')}: {supportContact}
        </p>

        {session?.role === 'owner' && (
          <div className="pt-2 border-t border-border space-y-3">
            <label className="flex items-center justify-between gap-2 min-h-touch">
              <span className="text-label text-ink">{t('settings.staffLoginDuration')}</span>
              <select
                value={staffSessionDays}
                onChange={async (e) => {
                  const val = Number(e.target.value) === 15 ? 15 : 7;
                  setStaffSessionDays(val);
                  localStorage.setItem('tillivo.staffSessionDays', String(val));
                  await authRepo.updateStaffSessionDays(val);
                }}
                className="h-10 rounded-md border border-border bg-surface px-2.5 text-label text-ink"
              >
                <option value={7}>{t('settings.days7')}</option>
                <option value={15}>{t('settings.days15')}</option>
              </select>
            </label>

            <label className="flex items-center justify-between gap-2 min-h-touch cursor-pointer">
              <span className="text-label text-ink">{t('passkey.allowStaff')}</span>
              <input
                type="checkbox"
                checked={allowStaffPasskeys}
                onChange={async (e) => {
                  const next = e.target.checked;
                  setAllowStaffPasskeys(next);
                  localStorage.setItem('tillivo.allowStaffPasskeys', String(next));
                  await authRepo.updateAllowStaffPasskeys(next);
                }}
                className="h-5 w-5 accent-accent"
              />
            </label>

            <Link
              to="/account/devices"
              className="flex items-center justify-between gap-2 min-h-touch text-label font-medium text-accent"
            >
              <span>{t('settings.manageDevicesLink')}</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        )}
      </div>

      <div className="rounded-md border border-border bg-surface divide-y divide-border">
        <Link
          to="/sync"
          className="p-4 flex items-center justify-between gap-3 min-h-touch hover:bg-surface-2/60"
        >
          <div>
            <p className="text-body font-medium text-ink">{t('sync.dataStatusTitle')}</p>
            <p className="text-caption text-ink-2">{t('sync.dataStatusHint')}</p>
          </div>
          <ChevronRight className="h-4 w-4 text-ink-3" aria-hidden="true" />
        </Link>

        {session?.role === 'owner' && (
          <div className="p-4 space-y-2">
            {removeError && (
              <p role="alert" className="text-caption text-danger">
                {removeError}
              </p>
            )}
            <button
              type="button"
              disabled={removing}
              onClick={async () => {
                if (!session) return;
                if (!window.confirm(t('settings.confirmRemoveShop'))) return;
                setRemoveError(null);
                setRemoving(true);
                try {
                  await authRepo.removeLocalShop(session.orgId);
                  navigate('/');
                } catch (err) {
                  setRemoveError(
                    err instanceof Error ? t(err.message) : t('settings.removeShopFailed'),
                  );
                } finally {
                  setRemoving(false);
                }
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-danger/30 bg-danger-soft px-4 min-h-touch text-label font-medium text-danger disabled:opacity-60"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>{t('settings.removeShop')}</span>
            </button>
          </div>
        )}
      </div>

      <div className="rounded-md border border-border bg-surface p-4 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-heading text-ink">{t('settings.aboutTitle')}</h2>
          {BRAND.appStage === 'beta' && (
            <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-caption font-medium text-ink-2">
              {t('settings.betaChip')}
            </span>
          )}
        </div>
        <p className="text-caption text-ink-2">{t('settings.aboutText')}</p>
      </div>

      <div className="rounded-md border border-border bg-surface p-4 space-y-3">
        <h2 className="text-heading text-ink">{t('scanner.testTitle')}</h2>
        <p className="text-caption text-ink-2">{t('scanner.testHint')}</p>
        {scannerTestResult && (
          <div
            role="status"
            className="rounded-sm bg-success-soft px-3 py-2 text-label font-medium text-success tabular-nums"
          >
            {t('scanner.testSuccess', { code: scannerTestResult })}
          </div>
        )}
        <button
          type="button"
          onClick={() => setScannerTestOpen(true)}
          className="inline-flex items-center gap-2 rounded-md border border-border bg-surface-2 px-4 min-h-touch text-label font-medium text-ink"
        >
          <ScanBarcode className="h-5 w-5 text-accent" aria-hidden="true" />
          <span>{t('scanner.testButton')}</span>
        </button>
      </div>

      <BarcodeScannerModal
        open={scannerTestOpen}
        onScan={(code) => {
          setScannerTestResult(code);
          return { status: 'captured', code };
        }}
        onClose={() => setScannerTestOpen(false)}
      />

      <WhatsAppSettingsCard />

      <div className="rounded-md border border-border bg-surface p-4 space-y-3">
        <h2 className="text-heading text-ink">{t('labelReader.settingsTitle')}</h2>
        <p className="text-caption text-ink-2">{t('labelReader.onDeviceBadge')}</p>

        <label className="flex items-center justify-between gap-3 min-h-touch cursor-pointer">
          <span className="text-body text-ink">{t('labelReader.enableLabelReader')}</span>
          <input
            type="checkbox"
            checked={labelEnabled}
            onChange={(e) => {
              const next = e.target.checked;
              setLabelEnabled(next);
              localStorage.setItem('tillivo.labelReader.enabled', String(next));
            }}
            className="h-5 w-5 accent-accent"
          />
        </label>

        <label className="flex items-center justify-between gap-3 min-h-touch cursor-pointer">
          <span className="text-body text-ink">{t('labelReader.enableIndianScripts')}</span>
          <input
            type="checkbox"
            checked={labelMultiLang}
            onChange={(e) => {
              const next = e.target.checked;
              setLabelMultiLang(next);
              localStorage.setItem('tillivo.labelReader.multiLang', String(next));
            }}
            className="h-5 w-5 accent-accent"
          />
        </label>

        {session && (
          <div className="pt-1 flex items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                await vocabRepo.resetForBusiness(session.activeBusinessId);
                setVocabResetDone(true);
              }}
              className="rounded-md border border-border bg-surface-2 px-3 min-h-touch text-label font-medium text-ink"
            >
              {t('labelReader.resetLearnedWords')}
            </button>
            {vocabResetDone && (
              <span className="text-caption text-emerald-700">
                {t('labelReader.learnedWordsCleared')}
              </span>
            )}
          </div>
        )}
      </div>

      {session?.role === 'owner' && storageStats && (
        <div className="rounded-md border border-border bg-surface p-4 space-y-1.5">
          <h2 className="text-heading text-ink">{t('settings.storageTitle')}</h2>
          <p className="text-body text-ink tabular-nums">
            {t('settings.photosUsage', {
              usedMb: (storageStats.usedBytes / (1024 * 1024)).toFixed(1),
              quotaMb: Math.round(storageStats.quotaBytes / (1024 * 1024)),
            })}
          </p>
          {storageStats.full ? (
            <p className="text-caption text-danger">{t('settings.photoStorageFull')}</p>
          ) : storageStats.nearLimit ? (
            <p className="text-caption text-warning">{t('settings.photoStorageNear')}</p>
          ) : null}
        </div>
      )}
    </section>
  );
}
