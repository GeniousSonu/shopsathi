import {
  CLIENT_SCHEMA_VERSION,
  fromServerRow,
  getAccessState,
  toServerRow,
  type RoleName,
  type SubscriptionSnapshot,
} from '@tillivo/shared';
import { accountRepo } from '../repos/accountRepo';
import { imageRepo } from '../repos/imageRepo';
import { ImageUploadError, imageStore } from '../storage/supabaseImageStore';
import {
  deleteOrgDb,
  getActiveOrgId,
  getOrgDb,
  metaDb,
  type SyncTableName,
  type TillivoDB,
} from '../../lib/db';
import {
  getDeviceLabel,
  getOrCreateDeviceId,
  isSupabaseConfigured,
  refreshSessionSingleFlight,
  supabase,
} from '../../lib/supabase';
import { computeBackoffMs } from './syncEngine';

const CHANNEL_NAME = 'tillivo-auth-sync';
const RESET_NOTICE_KEY = 'tillivo:reset_notice';

export type AuthSyncMessage =
  { type: 'logout' } | { type: 'login'; orgId: string } | { type: 'data_updated'; orgId: string };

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
  'product_images',
  'business_vocab',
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
    return navigator.locks.request('tillivo-sync-leader', { ifAvailable: true }, async (lock) => {
      if (!lock) return undefined;
      return fn();
    });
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

export type SyncErrorClass = 'environment' | 'permission_bug' | 'permission_denied' | 'data';

export function classifySyncError(
  sqlstate: string | undefined,
  reason: string | undefined,
  role: RoleName,
): { kind: SyncErrorClass; code: string } {
  const codeRaw = (sqlstate ?? '').toUpperCase();
  const msg = reason ?? '';
  if (
    codeRaw === '42703' ||
    codeRaw === '42P01' ||
    /column .* does not exist|relation .* does not exist|schema/i.test(msg)
  ) {
    return { kind: 'environment', code: `S-${codeRaw || 'SCHEMA'}` };
  }
  if (/timeout|connection|deadlock|rate.?limit|429|5\d\d|401|jwt|expired/i.test(msg)) {
    return { kind: 'environment', code: `S-${codeRaw || 'NET'}` };
  }
  if (codeRaw === '42501' || /row-level security|permission|forbidden/i.test(msg)) {
    if (role === 'owner' || role === 'manager') {
      return { kind: 'permission_bug', code: 'S-42501' };
    }
    return { kind: 'permission_denied', code: 'PERMISSION_DENIED' };
  }
  return { kind: 'data', code: `S-${codeRaw || 'DATA'}` };
}

export async function requeueQuarantinedRows(database: TillivoDB): Promise<number> {
  const rows = await database.quarantine.toArray();
  if (rows.length === 0) return 0;
  const nowIso = new Date().toISOString();
  await database.transaction('rw', [database.outbox, database.quarantine], async () => {
    for (const q of rows) {
      await database.outbox.update(q.id, {
        status: 'pending',
        attempts: 0,
        nextRetryAt: nowIso,
        lastError: null,
      });
      await database.quarantine.delete(q.id);
    }
  });
  return rows.length;
}

export async function requeueAllQuarantined(): Promise<number> {
  const orgId = getActiveOrgId();
  if (!orgId || orgId === 'default') return 0;
  return requeueQuarantinedRows(getOrgDb(orgId));
}

async function runPushAndPullForOrg(orgId: string): Promise<void> {
  if (
    !isSupabaseConfigured ||
    !supabase ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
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

    // Touch sliding device session (15d owner / 7d staff, 90d cap); end local session if revoked
    const touchRes = await supabase.rpc('session_touch', {
      p_device_id: getOrCreateDeviceId(),
      p_device_label: getDeviceLabel(),
    });
    if (touchRes.data && typeof touchRes.data === 'object' && 'ok' in touchRes.data) {
      const td = touchRes.data as {
        ok: boolean;
        reason?: string;
        is_new?: boolean;
        device_session_id?: string;
        expires_at?: string;
        staff_session_days?: number;
      };
      if (td.ok && td.is_new && td.device_session_id) {
        accountRepo.notifyNewDevice(td.device_session_id, document.documentElement.lang || 'en');
      }
      if (
        !td.ok &&
        (td.reason === 'revoked' || td.reason === 'membership_inactive' || td.reason === 'expired')
      ) {
        await metaDb.sessions.delete('current');
        broadcastAuthSync({ type: 'logout' });
        if (typeof window !== 'undefined') {
          window.location.assign('/login');
        }
        return;
      }
      if (td.ok && td.expires_at) {
        await metaDb.sessions.update('current', {
          expiresAt: td.expires_at,
          updatedAt: nowIso,
        });
      }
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

  // Auto-requeue quarantined rows once when client or server schema version changes
  const appVerKey = `v${CLIENT_SCHEMA_VERSION}`;
  const lastVerMeta = await database.syncMeta.get('last_requeue_version');
  if (lastVerMeta?.value !== appVerKey) {
    await requeueQuarantinedRows(database);
    await database.syncMeta.put({
      key: 'last_requeue_version',
      value: appVerKey,
      updatedAt: nowIso,
    });
  }

  // 3. Push pending outbox (batches of up to 100, ordered parents before children)
  const pending = await database.outbox
    .where('status')
    .equals('pending')
    .filter((row) => row.nextRetryAt <= nowIso)
    .toArray();

  const userRole: RoleName = session?.role ?? 'cashier';

  if (pending.length > 0) {
    pending.sort((a, b) => {
      const oa = SYNC_ORDER.indexOf(a.table);
      const ob = SYNC_ORDER.indexOf(b.table);
      if (oa !== ob) return oa - ob;
      return a.createdAt.localeCompare(b.createdAt);
    });

    const failedParents = new Set<string>();
    const sendBatch: Array<{
      entry: (typeof pending)[number];
      payload: Record<string, unknown>;
    }> = [];

    for (const item of pending.slice(0, 100)) {
      const parentId =
        item.table === 'variants'
          ? String(item.payload.productId ?? item.payload.product_id ?? '')
          : item.table === 'stock_movements' || item.table === 'bill_items'
            ? String(
                item.payload.variantId ??
                  item.payload.variant_id ??
                  item.payload.billId ??
                  item.payload.bill_id ??
                  '',
              )
            : '';
      if (parentId && failedParents.has(parentId)) {
        await database.outbox.update(item.id, {
          nextRetryAt: new Date(Date.now() + computeBackoffMs(item.attempts + 1)).toISOString(),
          lastError: `blocked_by_parent:${parentId}`,
        });
        continue;
      }
      sendBatch.push({
        entry: item,
        payload: toServerRow(item.table, item.payload),
      });
    }

    if (sendBatch.length > 0) {
      let pushRes = await supabase.rpc('sync_push', {
        batch: sendBatch.map(({ entry, payload }) => ({
          id: entry.rowId,
          table: entry.table,
          op: entry.op,
          payload,
        })),
        client_schema_version: CLIENT_SCHEMA_VERSION,
      });

      if (pushRes.error && /401|jwt|expired|unauthorized/i.test(pushRes.error.message)) {
        await refreshSessionSingleFlight().catch(() => undefined);
        pushRes = await supabase.rpc('sync_push', {
          batch: sendBatch.map(({ entry, payload }) => ({
            id: entry.rowId,
            table: entry.table,
            op: entry.op,
            payload,
          })),
          client_schema_version: CLIENT_SCHEMA_VERSION,
        });
      }

      if (pushRes.error) {
        for (const { entry } of sendBatch) {
          const nextAttempts = entry.attempts + 1;
          await database.outbox.update(entry.id, {
            attempts: nextAttempts,
            nextRetryAt: new Date(Date.now() + computeBackoffMs(nextAttempts)).toISOString(),
            lastError: pushRes.error.message,
          });
        }
      } else {
        const rawData = pushRes.data as
          | Array<{
              id: string;
              table: SyncTableName;
              status: 'ok' | 'duplicate' | 'rejected';
              sqlstate?: string;
              reason?: string;
            }>
          | {
              schema_version?: number;
              min_supported_version?: number;
              client_upgrade_required?: boolean;
              results?: Array<{
                id: string;
                table: SyncTableName;
                status: 'ok' | 'duplicate' | 'rejected';
                sqlstate?: string;
                reason?: string;
              }>;
            };

        const handshake = !Array.isArray(rawData) ? rawData : null;
        if (handshake?.client_upgrade_required) {
          await database.syncMeta.put({
            key: 'client_upgrade_required',
            value: '1',
            updatedAt: nowIso,
          });
          return;
        }
        if (handshake?.schema_version && handshake.schema_version < CLIENT_SCHEMA_VERSION) {
          // Server migration not applied yet: hold quietly and retry later
          return;
        }

        const results = Array.isArray(rawData) ? rawData : (rawData?.results ?? []);
        const byRowId = new Map(results.map((r) => [`${r.table}:${r.id}`, r]));

        for (const { entry } of sendBatch) {
          const res = byRowId.get(`${entry.table}:${entry.rowId}`);
          if (!res) continue;
          if (res.status === 'ok' || res.status === 'duplicate') {
            await database.outbox.update(entry.id, { status: 'done', lastError: null });
          } else {
            failedParents.add(entry.rowId);
            const classified = classifySyncError(res.sqlstate, res.reason, userRole);
            if (classified.kind === 'environment' || classified.kind === 'permission_bug') {
              // Never quarantine environment/schema/platform-permission bugs
              const nextAttempts = entry.attempts + 1;
              await database.outbox.update(entry.id, {
                attempts: nextAttempts,
                nextRetryAt: new Date(Date.now() + computeBackoffMs(nextAttempts)).toISOString(),
                lastError: `${classified.code}: ${res.reason ?? 'Environment error'}`,
              });
              await database.syncMeta.put({
                key: 'sync_schema_error',
                value: JSON.stringify({ table: entry.table, code: classified.code, at: nowIso }),
                updatedAt: nowIso,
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
                errorCode: classified.code,
                appVersion: appVerKey,
                blockedByParent: null,
                payload: entry.payload,
                createdAt: nowIso,
              });
            }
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

  const pullRes = await supabase.rpc('sync_pull', {
    cursors,
    page_limit: 200,
    client_schema_version: CLIENT_SCHEMA_VERSION,
  });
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
        const localRow = fromServerRow(tbl as SyncTableName, r);
        if (tbl === 'product_images') await database.productImages.put(localRow as never);
        else if (tbl === 'business_vocab') await database.businessVocab.put(localRow as never);
        else if (tbl === 'products') await database.products.put(localRow as never);
        else if (tbl === 'variants') await database.variants.put(localRow as never);
      }
      await database.syncState.put({
        table: tbl as SyncTableName,
        lastPulledAt: nowIso,
        lastSeq: maxSeq,
      });
    }
  }

  // 5. Ordered binary upload lane for product_images (metadata already pushed above)
  await uploadPendingProductImages(database, nowIso);

  await database.syncMeta.put({
    key: 'last_synced_at',
    value: nowIso,
    updatedAt: nowIso,
  });
  broadcastAuthSync({ type: 'data_updated', orgId });
}

export async function uploadPendingProductImages(
  database: TillivoDB,
  nowIso = new Date().toISOString(),
): Promise<void> {
  const pendingBlobs = await database.localImages.where('status').equals('local').toArray();
  for (const blobRow of pendingBlobs) {
    const meta = await database.productImages.get(blobRow.id);
    if (!meta) continue;
    if (meta.status === 'ready') {
      await database.localImages.update(blobRow.id, { status: 'uploaded', lastError: null });
      continue;
    }
    if (!blobRow.mainBlob) continue;

    try {
      const signed = await imageStore.requestUploadUrls({
        imageId: meta.id,
        businessId: meta.businessId,
        bytes: blobRow.mainBlob.size,
        thumbBytes: blobRow.thumbBlob.size,
        mime: meta.mime,
      });
      await imageStore.uploadToSignedUrl(signed.mainUploadUrl, blobRow.mainBlob, meta.mime);
      await imageStore.uploadToSignedUrl(signed.thumbUploadUrl, blobRow.thumbBlob, meta.mime);
      const confirm = await imageStore.confirmUpload(meta.id);

      await database.localImages.update(blobRow.id, { status: 'uploaded', lastError: null });
      await database.productImages.update(meta.id, { status: 'ready', updatedAt: nowIso });
      if (typeof confirm.orgUsedBytes === 'number') {
        await database.syncMeta.put({
          key: 'org_storage_bytes',
          value: String(confirm.orgUsedBytes),
          updatedAt: nowIso,
        });
      }
      await imageRepo.evictOldMainBlobs();
    } catch (err) {
      const isEnv = err instanceof ImageUploadError ? err.isEnvironment : true;
      const code = err instanceof ImageUploadError ? err.code : 'UPLOAD_NET_ERROR';
      const msg = err instanceof Error ? err.message : 'Upload failed';
      if (isEnv) {
        // Environment/storage/network error: keep 'local' so it retries, NEVER quarantine
        await database.localImages.update(blobRow.id, {
          attempts: blobRow.attempts + 1,
          lastError: `${code}: ${msg}`,
        });
      } else {
        await database.localImages.update(blobRow.id, {
          status: 'failed',
          attempts: blobRow.attempts + 1,
          lastError: `${code}: ${msg}`,
        });
        await database.quarantine.put({
          id: `img:${blobRow.id}`,
          table: 'product_images',
          rowId: blobRow.id,
          reason: msg,
          errorCode: code,
          appVersion: `v${CLIENT_SCHEMA_VERSION}`,
          blockedByParent: null,
          payload: { id: meta.id, businessId: meta.businessId },
          createdAt: nowIso,
        });
      }
    }
  }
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
