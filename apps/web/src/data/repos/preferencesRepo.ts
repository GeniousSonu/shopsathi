import { db } from '../../lib/db';

export interface PreferencesRepository {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export const preferencesRepo: PreferencesRepository = {
  async get(key: string): Promise<string | null> {
    try {
      const row = await db.preferences.get(key);
      return row?.value ?? null;
    } catch {
      return null;
    }
  },
  async set(key: string, value: string): Promise<void> {
    try {
      await db.preferences.put({
        key,
        value,
        updatedAt: new Date().toISOString(),
      });
    } catch {
      // Ignore IndexedDB errors in restricted environments
    }
  },
};

