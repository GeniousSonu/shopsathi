import { getAccessState, type SubscriptionSnapshot } from '@tillivo/shared';
import {
  deleteOrgDb,
  getActiveOrgId,
  getOrgDb,
  metaDb,
  type SyncTableName,
  type TillivoDB,
} from '../../lib/db';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { computeBackoffMs } from './syncEngine';

const CHANNEL_NAME = 'tillivo-auth-sync';
const RESET_NOTICE_KEY = 'tillivo:reset_notice';

export type AuthSyncMessage =
  | { type: 'logout' }
  | { type: 'login'; orgId: string }
  | { type: 'data_updated'; orgId: string };

let channel: BroadcastChannel | null = null;
function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL_NAME);
  }
  return channel;
}

export function broadcastAuthSync(msg: AuthSyncMessage): void {
  try {
    getChannel()?.postMessage(msg);
  } catch {
    // ignore broadcast errors
  }
}

export function subscribeAuthSync(handler: (msg: AuthSyncMessage) => void): () => void {
  const ch = getChannel();
  if (!ch) return () => undefined;
  const listener = (ev: MessageEvent<AuthSyncMessage>) => {
    if (ev.data?.type) handler(ev.data);
  };
  ch.addEventListener('message', listener);
  return () => ch.removeEventListener('message', listener);
}

export function consumeResetNotice(): boolean {
  try {
    const val = sessionStorage.getItem(RESET_NOTICE_KEY);
    if (val === '1') {
      sessionStorage.removeItem(RESET_NOTICE_KEY);
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

const SYNC_ORDER: SyncTableName[] = [
  'businesses',
  'categories',
  'devices',
  'products',
  'variants',
  'customers',
  'bills',
  'bill_items',
  'payments',
  'stock_movements',
  'coin_ledger',
  'credit_ledger',
  'returns',
  'return_items',
  'audit_log',
];

async function withLeadership<T>(fn: () => Promise<T>): Promise<T | undefined> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(
      'tillivo-sync-leader',
      { ifAvailable: true },
      async (lock) => {
        if (!lock) return undefined;
        return fn();
      },
    );
  }
  return fn();
}

export async function registerBackgroundSync(): Promise<void> {
  try {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const reg = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    };
    await reg.sync?.register('tillivo-outbox-sync');
  } catch {
    // Background Sync API not supported in all browsers
  }
}

async function runPushAndPullForOrg(orgId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return;
  }

  const database: TillivoDB = getOrgDb(orgId);
  const nowIso = new Date().toISOString();

  // 1. Check platform_config first (safe data wipe)
  const { data: cfg } = await supabase
    .from('platform_config')
    .select('data_epoch, reset_local, support_contact')
    .eq('id', 1)
    .maybeSingle();

  if (cfg) {
    const localEpochRow = await database.syncMeta.get('data_epoch');
    const localEpoch = localEpochRow ? Number(localEpochRow.value) : null;
    await database.syncMeta.put({
      key: 'support_contact',
      value: String(cfg.support_contact ?? 'support@tillivo.in'),
      updatedAt: nowIso,
    });

    if (localEpoch !== null && Number(cfg.data_epoch) !== localEpoch && cfg.reset_local) {
      await deleteOrgDb(orgId);
      await metaDb.sessions.delete('current');
      await supabase.auth.signOut().catch(() => undefined);
      try {
        sessionStorage.setItem(RESET_NOTICE_KEY, '1');
      } catch {
        // ignore
      }
      broadcastAuthSync({ type: 'logout' });
      if (typeof window !== 'undefined') {
        window.location.assign('/');
      }
      return;
    }

    if (localEpoch === null || Number(cfg.data_epoch) !== localEpoch) {
      await database.syncMeta.put({
        key: 'data_epoch',
        value: String(cfg.data_epoch),
        updatedAt: nowIso,
      });
    }
  }

  // 2. Check disabled staff / active membership & subscription entitlement
  const session = await metaDb.sessions.get('current');
  if (session && session.orgId === orgId) {
    const [{ data: mem }, { data: sub }] = await Promise.all([
      supabase
        .from('memberships')
        .select('active')
        .eq('user_id', session.userId)
        .eq('org_id', orgId)
        .maybeSingle(),
      supabase.from('subscriptions').select('*').eq('org_id', orgId).maybeSingle(),
    ]);

    if (mem && mem.active === false) {
      await metaDb.sessions.delete('current');
      broadcastAuthSync({ type: 'logout' });
      if (typeof window !== 'undefined') {
        window.location.assign('/login');
      }
      return;
    }

    if (sub) {
      const snap: SubscriptionSnapshot = {
        plan: sub.plan,
        status: sub.status,
        startsAt: sub.starts_at,
        endsAt: sub.ends_at,
        source: sub.source,
        paymentRef: sub.payment_ref,
        notes: sub.notes,
        updatedAt: sub.updated_at,
      };
      await database.syncMeta.put({
        key: 'subscription',
        value: JSON.stringify(snap),
        updatedAt: nowIso,
      });
    }
  }

  // 3. Push pending outbox (batches of up to 100, ordered parents before children)
  const pending = await database.outbox
    .where('status')
    .equals('pending')
    .filter((row) => row.nextRetryAt <= nowIso)
    .toArray();

  if (pending.length > 0) {
    pending.sort((a, b) => {
      const oa = SYNC_ORDER.indexOf(a.table);
      const ob = SYNC_ORDER.indexOf(b.table);
      if (oa !== ob) return oa - ob;
      return a.createdAt.localeCompare(b.createdAt);
    });

    const batch = pending.slice(0, 100).map((item) => ({
      id: item.rowId,
      outboxId: item.id,
      table: item.table,
      op: item.op,
      payload: item.payload,
    }));

    let pushRes = await supabase.rpc('sync_push', {
      batch: batch.map(({ id, table, op, payload }) => ({ id, table, op, payload })),
    });

    if (pushRes.error && /401|jwt|expired|unauthorized/i.test(pushRes.error.message)) {
      await supabase.auth.refreshSession().catch(() => undefined);
      pushRes = await supabase.rpc('sync_push', {
        batch: batch.map(({ id, table, op, payload }) => ({ id, table, op, payload })),
      });
    }

    if (pushRes.error) {
      for (const item of pending.slice(0, 100)) {
        const nextAttempts = item.attempts + 1;
        await database.outbox.update(item.id, {
          attempts: nextAttempts,
          nextRetryAt: new Date(Date.now() + computeBackoffMs(nextAttempts)).toISOString(),
          lastError: pushRes.error.message,
        });
      }
    } else if (Array.isArray(pushRes.data)) {
      const results = pushRes.data as Array<{
        id: string;
        table: SyncTableName;
        status: 'ok' | 'duplicate' | 'rejected';
        reason?: string;
      }>;
      const byRowId = new Map(results.map((r) => [`${r.table}:${r.id}`, r]));
      for (const entry of pending.slice(0, 100)) {
        const res = byRowId.get(`${entry.table}:${entry.rowId}`);
        if (!res) continue;
        if (res.status === 'ok' || res.status === 'duplicate') {
          await database.outbox.update(entry.id, { status: 'done', lastError: null });
        } else {
          const isTransient = /timeout|connection|deadlock/i.test(res.reason ?? '');
          if (isTransient) {
            const nextAttempts = entry.attempts + 1;
            await database.outbox.update(entry.id, {
              attempts: nextAttempts,
              nextRetryAt: new Date(Date.now() + computeBackoffMs(nextAttempts)).toISOString(),
              lastError: res.reason ?? 'Transient error',
            });
          } else {
            await database.outbox.update(entry.id, {
              status: 'failed',
              lastError: res.reason ?? 'Rejected',
            });
            await database.quarantine.put({
              id: entry.id,
              table: entry.table,
              rowId: entry.rowId,
              reason: res.reason ?? 'Rejected by server',
              payload: entry.payload,
              createdAt: nowIso,
            });
          }
        }
      }
    }
  }

  // 4. Keyset pull using sync_seq > cursor
  const states = await database.syncState.toArray();
  const cursors: Record<string, number> = {};
  for (const s of states) {
    if (s.lastSeq) cursors[s.table] = s.lastSeq;
  }

  const pullRes = await supabase.rpc('sync_pull', { cursors, page_limit: 200 });
  if (!pullRes.error && pullRes.data) {
    const payload = pullRes.data as {
      changes?: Record<string, Array<Record<string, unknown>>>;
    };
    const changes = payload.changes ?? {};
    for (const [tbl, rows] of Object.entries(changes)) {
      if (!Array.isArray(rows) || rows.length === 0) continue;
      let maxSeq = cursors[tbl] ?? 0;
      for (const r of rows) {
        const seq = Number(r.sync_seq ?? 0);
        if (seq > maxSeq) maxSeq = seq;
      }
      await database.syncState.put({
        table: tbl as SyncTableName,
        lastPulledAt: nowIso,
        lastSeq: maxSeq,
      });
    }
  }

  await database.syncMeta.put({
    key: 'last_synced_at',
    value: nowIso,
    updatedAt: nowIso,
  });
  broadcastAuthSync({ type: 'data_updated', orgId });
}

let debounceTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleSilentSync(debounceMs = 300): void {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    void triggerSilentSync();
  }, debounceMs);
  void registerBackgroundSync();
}

export async function triggerSilentSync(): Promise<void> {
  const orgId = getActiveOrgId();
  if (!orgId || orgId === 'default') return;
  await withLeadership(() => runPushAndPullForOrg(orgId)).catch(() => undefined);
}

export async function flushOutboxWithTimeout(orgId: string, timeoutMs = 8000): Promise<void> {
  if (!orgId || orgId === 'default') return;
  await Promise.race([
    runPushAndPullForOrg(orgId).catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

export async function getCachedAccessEvaluation(orgId: string) {
  const database = getOrgDb(orgId);
  const row = await database.syncMeta.get('subscription');
  const sub = row ? (JSON.parse(row.value) as SubscriptionSnapshot) : null;
  return getAccessState(sub, new Date());
}

export async function getCachedSupportContact(orgId: string): Promise<string> {
  const database = getOrgDb(orgId);
  const row = await database.syncMeta.get('support_contact');
  return row?.value || 'support@tillivo.in';
}

export function startSilentSyncLifecycle(): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const onOnline = () => void triggerSilentSync();
  const onVisible = () => {
    if (document.visibilityState === 'visible') {
      void triggerSilentSync();
    }
  };

  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onVisible);

  const intervalId = setInterval(() => {
    if (document.visibilityState === 'visible') {
      void triggerSilentSync();
    }
  }, 30_000);

  let channelSub: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
  if (isSupabaseConfigured && supabase) {
    channelSub = supabase
      .channel('tillivo-realtime-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bills' }, () => {
        scheduleSilentSync(150);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
        scheduleSilentSync(150);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'variants' }, () => {
        scheduleSilentSync(150);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'platform_config' }, () => {
        void triggerSilentSync();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'subscriptions' }, () => {
        void triggerSilentSync();
      })
      .subscribe();
  }

  void triggerSilentSync();

  return () => {
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisible);
    clearInterval(intervalId);
    if (channelSub && supabase) {
      void supabase.removeChannel(channelSub);
    }
  };
}

