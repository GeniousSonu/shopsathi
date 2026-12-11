import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Copy, RefreshCw } from 'lucide-react';
import { db } from '../../lib/db';
import { requeueAllQuarantined, triggerSilentSync } from '../../data/sync/silentSync';

export function SyncStatusPage() {
  const { t } = useTranslation();
  const [retrying, setRetrying] = useState(false);
  const [copied, setCopied] = useState(false);

  const pendingCount =
    useLiveQuery(() => db.outbox.where('status').equals('pending').count(), []) ?? 0;
  const quarantined = useLiveQuery(() => db.quarantine.toArray(), []) ?? [];
  const lastSyncedRow = useLiveQuery(() => db.syncMeta.get('last_synced_at'), []);

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await requeueAllQuarantined();
      await triggerSilentSync();
    } finally {
      setRetrying(false);
    }
  };

  const handleCopyDiagnostics = async () => {
    const diag = {
      lastUploadedAt: lastSyncedRow?.value ?? null,
      waitingItems: pendingCount,
      quarantinedCount: quarantined.length,
      quarantinedReasons: quarantined.map((q) => ({
        table: q.table,
        errorCode: q.errorCode ?? 'S-DATA',
        reason: q.reason,
      })),
    };
    await navigator.clipboard?.writeText(JSON.stringify(diag, null, 2)).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section className="mx-auto max-w-[900px] space-y-4">
      <h1 className="text-title text-ink">{t('sync.dataStatusTitle')}</h1>

      <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
        <div className="flex items-center justify-between text-label">
          <span className="text-ink-2">{t('sync.lastUploadTime')}</span>
          <span className="font-code text-ink">
            {lastSyncedRow?.value ? new Date(lastSyncedRow.value).toLocaleString() : '—'}
          </span>
        </div>

        <div className="flex items-center justify-between text-label">
          <span className="text-ink-2">{t('sync.itemsWaiting')}</span>
          <span className="font-code text-ink">{pendingCount}</span>
        </div>

        <div className="flex items-center justify-between text-label">
          <span className="text-ink-2">{t('sync.needsAttention')}</span>
          <span className="font-code text-ink">{quarantined.length}</span>
        </div>

        <div className="pt-2 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={retrying}
            onClick={() => void handleRetry()}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-touch px-4 text-label font-semibold text-on-accent disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{t('common.retry', { defaultValue: 'Try again' })}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyDiagnostics()}
            className="inline-flex items-center justify-center gap-2 rounded-md border border-border bg-surface min-h-touch px-4 text-label font-medium text-ink"
          >
            <Copy className="h-4 w-4 text-ink-2" aria-hidden="true" />
            <span>{copied ? t('sync.copied') : t('sync.copyDiagnostics')}</span>
          </button>
        </div>
      </div>

      {quarantined.length > 0 && (
        <div className="rounded-lg border border-border bg-surface p-4 space-y-2">
          <h2 className="text-heading text-ink">{t('sync.itemsNeedingAttention')}</h2>
          <ul className="divide-y divide-border">
            {quarantined.map((q) => (
              <li key={q.id} className="py-2 text-label flex items-center justify-between gap-2">
                <span className="font-code text-ink-2">{q.table}</span>
                <span className="text-danger">
                  {q.errorCode === 'PERMISSION_DENIED'
                    ? t('sync.permissionDenied')
                    : t('sync.errorCodeLine', { code: q.errorCode ?? 'S-DATA' })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
