import Dexie from 'dexie';
import { db, TillivoDB } from './db';

const LEGACY_DB_NAME = 'shopsathi_local';
const LEGACY_LANG_KEY = 'shopsathi_language';
const NEW_LANG_KEY = 'tillivo_language';

/**
 * One-time safe migration from legacy localStorage & IndexedDB ('shopsathi_local')
 * to 'tillivo_local'. Verifies row counts match before deleting legacy DB.
 */
export async function migrateLegacyLocalData(targetDb: TillivoDB = db): Promise<boolean> {
  if (typeof localStorage !== 'undefined') {
    const oldLang = localStorage.getItem(LEGACY_LANG_KEY);
    if (oldLang && !localStorage.getItem(NEW_LANG_KEY)) {
      localStorage.setItem(NEW_LANG_KEY, oldLang);
    }
    if (oldLang) {
      localStorage.removeItem(LEGACY_LANG_KEY);
    }
  }

  const hasLegacy = await Dexie.exists(LEGACY_DB_NAME);
  if (!hasLegacy) return false;

  const legacyDb = new TillivoDB(LEGACY_DB_NAME);
  await legacyDb.open();
  await targetDb.open();

  try {
    const existingTargetBills = await targetDb.bills.count();
    const existingTargetProducts = await targetDb.products.count();
    const existingTargetOutbox = await targetDb.outbox.count();
    if (existingTargetBills > 0 || existingTargetProducts > 0 || existingTargetOutbox > 0) {
      return false;
    }

    const tableNames = legacyDb.tables.map((t) => t.name);
    for (const name of tableNames) {
      const srcTable = legacyDb.table(name);
      const dstTable = targetDb.table(name);
      const rows = await srcTable.toArray();
      if (rows.length > 0) {
        await dstTable.bulkPut(rows);
      }
      const dstCount = await dstTable.count();
      if (dstCount < rows.length) {
        throw new Error(`Migration count mismatch on table ${name}`);
      }
    }

    legacyDb.close();
    await Dexie.delete(LEGACY_DB_NAME);
    return true;
  } finally {
    if (legacyDb.isOpen()) legacyDb.close();
  }
}
