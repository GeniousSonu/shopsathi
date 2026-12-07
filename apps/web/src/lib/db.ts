import Dexie, { type Table } from 'dexie';

export interface LocalPreference {
  key: string;
  value: string;
  updatedAt: string;
}

/**
 * Local IndexedDB database (source of truth on device per PRD 6.1).
 * Domain tables and sync outbox will be added in M2.
 */
export class ShopSathiDB extends Dexie {
  preferences!: Table<LocalPreference, string>;

  constructor() {
    super('shopsathi_local');
    this.version(1).stores({
      preferences: 'key, updatedAt',
    });
  }
}

export const db = new ShopSathiDB();

