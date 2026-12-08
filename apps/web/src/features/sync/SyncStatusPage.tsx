import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { db } from '../../lib/db';
import { pullChanges, pushOutbox } from '../../data/sync/syncEngine';
import { supabaseSyncTransport } from '../../data/sync/supabaseTransport';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useState } from 'react';

export function SyncStatusPage() {
  const { t } = useTranslation();
  const isOnline = useOnlineStatus();
  const [syncing, setSyncing] = useState(false);

  const pendingItems = useLiveQuery(
    () => db.outbox.where('status').equals('pending').toArray(),
    [],
  );
  const failedItems = useLiveQuery(() => db.outbox.where('status').equals('failed').toArray(), []);

  const handleSyncNow = async () => {
    if (!isOnline || !isSupabaseConfigured) return;
    setSyncing(true);
    try {
      await pushOutbox(db, supabaseSyncTransport);
      await pullChanges(db, supabaseSyncTransport);
    } finally {
      setSyncing(false);
    }
  };

  const handleRetryFailed = async (id: string) => {
    await db.outbox.update(id, {
      status: 'pending',
      nextRetryAt: new Date().toISOString(),
    });
  };

  return (
    <section className="mx-auto max-w-[900px] space-y-4">
      <div className="rounded-md border border-border bg-surface p-4 space-y-3">
        <h1 className="text-title text-ink">{t('sync.title')}</h1>
        <p className="text-label text-ink-2">
          {t('sync.pendingCount', { count: pendingItems?.length ?? 0 })}
        </p>

        <button
          type="button"
          disabled={!isOnline || syncing || !isSupabaseConfigured}
          onClick={() => void handleSyncNow()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover min-h-touch px-4 text-body font-semibold text-on-accent disabled:bg-surface-2 disabled:text-ink-3"
        >
          <RefreshCw className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          <span>{syncing ? t('sync.syncing') : t('sync.syncNow')}</span>
        </button>

        {!isSupabaseConfigured && (
          <p className="text-caption text-ink-2">{t('sync.localOnlyNote')}</p>
        )}
      </div>

      <div className="rounded-md border border-border bg-surface p-4 space-y-3">
        <h2 className="text-heading text-ink">{t('sync.needsAttention')}</h2>
        {!failedItems || failedItems.length === 0 ? (
          <div className="flex items-center gap-2 text-label text-success">
            <CheckCircle2 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('sync.allClear')}</span>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {failedItems.map((item) => (
              <li key={item.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-label text-danger">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.table}</span>
                  </div>
                  <p className="text-caption text-ink-2 truncate">{item.lastError}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRetryFailed(item.id)}
                  className="shrink-0 rounded-md border border-border bg-surface px-3 min-h-touch text-label text-ink"
                >
                  {t('sync.retry')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
