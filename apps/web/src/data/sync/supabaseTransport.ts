import { supabase } from '../../lib/supabase';
import type { SyncPushItem, SyncPushResult, SyncTransport } from './syncEngine';

export const supabaseSyncTransport: SyncTransport = {
  async push(items: SyncPushItem[]): Promise<SyncPushResult> {
    if (!supabase) {
      return {
        ackedIds: [],
        failed: items.map((i) => ({
          id: i.id,
          error: 'Supabase not configured',
          permanent: false,
        })),
      };
    }

    const ackedIds: string[] = [];
    const failed: SyncPushResult['failed'] = [];

    for (const item of items) {
      const { error } =
        item.op === 'insert'
          ? await supabase.from(item.table).insert(item.payload)
          : await supabase.from(item.table).upsert(item.payload, { onConflict: 'id' });

      if (!error || error.code === '23505') {
        // 23505 unique_violation on idempotent retry means row already exists on server
        ackedIds.push(item.id);
      } else {
        const isPermanent = error.code?.startsWith('22') || error.code?.startsWith('23') || false;
        failed.push({ id: item.id, error: error.message, permanent: isPermanent });
      }
    }

    return { ackedIds, failed };
  },

  async pull(table, sinceIso) {
    if (!supabase) return [];
    let query = supabase
      .from(table)
      .select('*')
      .order('updated_at', { ascending: true })
      .limit(500);
    if (sinceIso) {
      query = query.gt('updated_at', sinceIso);
    }
    const { data, error } = await query;
    if (error || !data) return [];
    return data as Array<Record<string, unknown>>;
  },
};
