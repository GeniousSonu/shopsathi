import {
  BufferJSON,
  initAuthCreds,
  makeCacheableSignalKeyStore,
  proto,
  type AuthenticationCreds,
  type SignalDataSet,
  type SignalDataTypeMap,
  type SignalKeyStore,
} from '@whiskeysockets/baileys';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Logger } from 'pino';
import { decryptAuthValue, encryptAuthValue } from './crypto.js';

export interface PostgresAuthState {
  creds: AuthenticationCreds;
  keys: SignalKeyStore;
  saveCreds: () => Promise<void>;
  clearAll: () => Promise<void>;
}

/**
 * Postgres-backed encrypted auth state for Baileys v7.
 * Stores creds and all v7 signal keys (including lid-mapping, device-list, tctoken)
 * encrypted with AES-256-GCM and wrapped with makeCacheableSignalKeyStore.
 */
export async function usePostgresAuthState(
  supabase: SupabaseClient,
  sessionId: string,
  encKeyBase64: string,
  logger: Logger,
): Promise<PostgresAuthState> {
  const readData = async <T>(key: string): Promise<T | null> => {
    const { data, error } = await supabase
      .from('wa_auth_state')
      .select('value')
      .eq('session_id', sessionId)
      .eq('key', key)
      .maybeSingle();

    if (error) {
      logger.error({ err: error.message, sessionId }, 'Failed reading wa_auth_state');
      return null;
    }
    if (!data?.value) return null;

    const decrypted = decryptAuthValue(data.value, encKeyBase64);
    return JSON.parse(decrypted, BufferJSON.reviver) as T;
  };

  const writeData = async (key: string, value: unknown): Promise<void> => {
    const serialized = JSON.stringify(value, BufferJSON.replacer);
    const encrypted = encryptAuthValue(serialized, encKeyBase64);
    const { error } = await supabase.from('wa_auth_state').upsert(
      {
        session_id: sessionId,
        key,
        value: encrypted,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'session_id,key' },
    );
    if (error) {
      throw new Error(`Failed writing wa_auth_state: ${error.message}`);
    }
  };

  const removeData = async (key: string): Promise<void> => {
    const { error } = await supabase
      .from('wa_auth_state')
      .delete()
      .eq('session_id', sessionId)
      .eq('key', key);
    if (error) {
      throw new Error(`Failed deleting wa_auth_state: ${error.message}`);
    }
  };

  const creds = (await readData<AuthenticationCreds>('creds')) ?? initAuthCreds();

  const rawKeys: SignalKeyStore = {
    get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
      const data: { [id: string]: SignalDataTypeMap[T] } = {};
      await Promise.all(
        ids.map(async (id) => {
          let value = await readData<SignalDataTypeMap[T]>(`${type}-${id}`);
          if (type === 'app-state-sync-key' && value) {
            value = proto.Message.AppStateSyncKeyData.fromObject(
              value as Record<string, unknown>,
            ) as unknown as SignalDataTypeMap[T];
          }
          if (value !== null) {
            data[id] = value;
          }
        }),
      );
      return data;
    },
    set: async (data: SignalDataSet) => {
      const ops: Promise<void>[] = [];
      for (const category of Object.keys(data) as Array<keyof SignalDataSet>) {
        const categoryMap = data[category];
        if (!categoryMap) continue;
        for (const id of Object.keys(categoryMap)) {
          const val = categoryMap[id];
          const storageKey = `${category}-${id}`;
          if (val) {
            ops.push(writeData(storageKey, val));
          } else {
            ops.push(removeData(storageKey));
          }
        }
      }
      await Promise.all(ops);
    },
  };

  const quietLogger = logger.child({ component: 'baileys-keys' }, { level: 'silent' });

  return {
    creds,
    keys: makeCacheableSignalKeyStore(rawKeys, quietLogger),
    saveCreds: async () => {
      await writeData('creds', creds);
    },
    clearAll: async () => {
      await supabase.from('wa_auth_state').delete().eq('session_id', sessionId);
    },
  };
}

