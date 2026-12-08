import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Download } from 'lucide-react';
import { BRAND } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { businessRepo } from '../../data/repos/businessRepo';
import { db } from '../../lib/db';
import { WhatsAppSettingsCard } from './WhatsAppSettingsCard';

export function SettingsPage() {
  const { t } = useTranslation();
  const { business, refreshSession } = useAuth();

  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [upiId, setUpiId] = useState('');
  const [gstin, setGstin] = useState('');
  const [footer, setFooter] = useState('');
  const [paper, setPaper] = useState<58 | 80>(58);
  const [saved, setSaved] = useState(false);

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
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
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

      <div className="rounded-md border border-border bg-surface p-4 space-y-1">
        <h2 className="text-heading text-ink">{t('settings.aboutTitle')}</h2>
        <p className="text-caption text-ink-2">{t('settings.aboutText')}</p>
      </div>

      <WhatsAppSettingsCard />
    </section>
  );
}
