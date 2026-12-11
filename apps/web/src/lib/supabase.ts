import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import {
  PROACTIVE_REFRESH_MARGIN_SEC,
  describeDevice,
  isTransientAuthError,
} from '@tillivo/shared';

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

/** Fired when the cloud session can never be refreshed again; AuthProvider logs out locally. */
export const SESSION_ENDED_EVENT = 'tillivo:session-ended';

const IDB_NAME = 'tillivo_auth_kv';
const IDB_STORE = 'kv';
const DEVICE_ID_KEY = 'tillivo_device_id';

function openAuthKvDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(key: string): Promise<string | null> {
  const db = await openAuthKvDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, value: string): Promise<void> {
  const db = await openAuthKvDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbRemove(key: string): Promise<void> {
  const db = await openAuthKvDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * IndexedDB-backed storage adapter with localStorage mirror so Android Chrome
 * localStorage eviction never loses the Supabase Auth session.
 */
export const idbAuthStorage = {
  async getItem(key: string): Promise<string | null> {
    const idbVal = await idbGet(key);
    if (idbVal !== null) {
      try {
        if (typeof localStorage !== 'undefined' && localStorage.getItem(key) !== idbVal) {
          localStorage.setItem(key, idbVal);
        }
      } catch {
        // ignore quota errors
      }
      return idbVal;
    }
    try {
      if (typeof localStorage !== 'undefined') {
        const lsVal = localStorage.getItem(key);
        if (lsVal !== null) {
          void idbSet(key, lsVal);
          return lsVal;
        }
      }
    } catch {
      // ignore
    }
    return null;
  },

  async setItem(key: string, value: string): Promise<void> {
    await idbSet(key, value);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
      }
    } catch {
      // ignore
    }
  },

  async removeItem(key: string): Promise<void> {
    await idbRemove(key);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(key);
      }
    } catch {
      // ignore
    }
  },
};

export function getOrCreateDeviceId(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const existing = localStorage.getItem(DEVICE_ID_KEY);
      if (existing) return existing;
      const id =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `dev-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
      void idbSet(DEVICE_ID_KEY, id);
      return id;
    }
  } catch {
    // ignore
  }
  return 'web-device';
}

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Device';
  return describeDevice(navigator.userAgent).label;
}

export const supabase: SupabaseClient | null =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: false, // Controlled single-flight via Web Locks below
          detectSessionInUrl: false,
          storage: idbAuthStorage,
        },
      })
    : null;

let proactiveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleProactiveRefresh(session: Session | null): void {
  if (proactiveTimer) {
    clearTimeout(proactiveTimer);
    proactiveTimer = null;
  }
  if (!session?.expires_at || typeof window === 'undefined') return;
  const nowSec = Math.floor(Date.now() / 1000);
  const refreshInMs = Math.max(
    5_000,
    (session.expires_at - nowSec - PROACTIVE_REFRESH_MARGIN_SEC) * 1000,
  );
  proactiveTimer = setTimeout(
    () => {
      void refreshSessionSingleFlight();
    },
    Math.min(refreshInMs, 24 * 60 * 60 * 1000),
  );
}

async function runLockedRefresh(): Promise<Session | null> {
  if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return null;
  }

  // Re-read storage: another tab may have already refreshed
  const { data: currentData } = await supabase.auth.getSession();
  const current = currentData.session;
  if (!current) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (current.expires_at && current.expires_at - nowSec > PROACTIVE_REFRESH_MARGIN_SEC) {
    scheduleProactiveRefresh(current);
    return current;
  }

  const attempt = async () => supabase!.auth.refreshSession();
  let res = await attempt();

  if (res.error) {
    if (isTransientAuthError(res.error)) {
      // Never sign out on transient errors (offline, 5xx, timeout)
      return current;
    }

    // Re-read storage in case another tab rotated the refresh token, then retry once
    await new Promise((r) => setTimeout(r, 400));
    const { data: reread } = await supabase.auth.getSession();
    if (
      reread.session?.expires_at &&
      reread.session.expires_at - Math.floor(Date.now() / 1000) > 60
    ) {
      scheduleProactiveRefresh(reread.session);
      return reread.session;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      res = await attempt();
    }
  }

  if (res.data?.session) {
    scheduleProactiveRefresh(res.data.session);
    return res.data.session;
  }
  if (res.error && !isTransientAuthError(res.error) && typeof window !== 'undefined') {
    // Refresh token is gone for good (signed out from another device, password reset).
    // Unsynced bills stay in this device's outbox and upload after the next sign-in.
    window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
  }
  return current;
}

/**
 * Single-flight token refresh protected by the Web Locks API across tabs & workers.
 * Never signs out on transient network/5xx errors.
 */
export async function refreshSessionSingleFlight(): Promise<Session | null> {
  if (!supabase) return null;
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request('tillivo_auth_refresh', async () => runLockedRefresh());
  }
  return runLockedRefresh();
}

export function startProactiveSessionManager(): () => void {
  if (!supabase || typeof window === 'undefined') return () => {};

  void supabase.auth.getSession().then(({ data }) => {
    scheduleProactiveRefresh(data.session);
  });

  const onResume = () => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      void refreshSessionSingleFlight();
    }
  };
  const onOnline = () => {
    void refreshSessionSingleFlight();
  };

  document.addEventListener('visibilitychange', onResume);
  window.addEventListener('online', onOnline);
  window.addEventListener('focus', onResume);

  return () => {
    if (proactiveTimer) clearTimeout(proactiveTimer);
    document.removeEventListener('visibilitychange', onResume);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('focus', onResume);
  };
}
