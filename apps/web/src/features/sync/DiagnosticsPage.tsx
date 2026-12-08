import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Check } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { db } from '../../lib/db';
import { getUnsyncedStats } from '../../data/sync/syncEngine';

export function DiagnosticsPage() {
  const { t } = useTranslation();
  const { business } = useAuth();
  const [info, setInfo] = useState({
    version: '0.1.0',
    deviceCode: 'D1',
    pending: 0,
    failed: 0,
    storageMb: '0',
  });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const load = async () => {
      const [stats, dev, est] = await Promise.all([
        getUnsyncedStats(db),
        business
          ? db.devices.where('businessId').equals(business.id).first()
          : Promise.resolve(null),
        navigator.storage?.estimate ? navigator.storage.estimate() : Promise.resolve({ usage: 0 }),
      ]);
      setInfo({
        version: '0.1.0',
        deviceCode: dev?.code ?? 'D1',
        pending: stats.pendingCount,
        failed: stats.failedCount,
        storageMb: ((est.usage ?? 0) / (1024 * 1024)).toFixed(2),
      });
    };
    void load();
  }, [business]);

  const handleCopy = async () => {
    await navigator.clipboard?.writeText(JSON.stringify(info, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section className="mx-auto max-w-[900px] space-y-4">
      <div className="rounded-md border border-border bg-surface p-4 space-y-3">
        <h1 className="text-title text-ink">{t('diagnostics.title')}</h1>
        <dl className="divide-y divide-border text-label">
          <div className="py-2 flex justify-between">
            <dt className="text-ink-2">{t('diagnostics.version')}</dt>
            <dd className="text-ink tabular-nums">{info.version}</dd>
          </div>
          <div className="py-2 flex justify-between">
            <dt className="text-ink-2">{t('diagnostics.deviceCode')}</dt>
            <dd className="text-ink tabular-nums">{info.deviceCode}</dd>
          </div>
          <div className="py-2 flex justify-between">
            <dt className="text-ink-2">{t('diagnostics.pendingOutbox')}</dt>
            <dd className="text-ink tabular-nums">{info.pending}</dd>
          </div>
          <div className="py-2 flex justify-between">
            <dt className="text-ink-2">{t('diagnostics.failedOutbox')}</dt>
            <dd className="text-ink tabular-nums">{info.failed}</dd>
          </div>
          <div className="py-2 flex justify-between">
            <dt className="text-ink-2">{t('diagnostics.storage')}</dt>
            <dd className="text-ink tabular-nums">{info.storageMb} MB</dd>
          </div>
        </dl>

        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-surface min-h-touch text-label text-ink"
        >
          {copied ? (
            <Check className="h-5 w-5 text-success" />
          ) : (
            <Copy className="h-5 w-5 text-ink-2" />
          )}
          <span>{copied ? t('diagnostics.copied') : t('diagnostics.copy')}</span>
        </button>
      </div>
    </section>
  );
}
