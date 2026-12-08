import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import {
  DEXIE_FIELDS_BY_TABLE,
  LOCAL_ONLY_FIELDS,
  SERVER_TABLE_COLUMNS,
  SYNCED_TABLES,
  mapClientFieldToServerColumn,
} from '../packages/shared/dist/index.js';

const { Client } = pg;
const DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:54329/tillivo_test';

async function main() {
  const errors = [];
  const dbTypesSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'packages/shared/src/database.types.ts'),
    'utf8',
  );

  // 1. Compare generatedSchema vs database.types.ts vs DEXIE_FIELDS_BY_TABLE
  for (const table of SYNCED_TABLES) {
    const serverCols = new Set(SERVER_TABLE_COLUMNS[table]);
    const localOnly = new Set(LOCAL_ONLY_FIELDS[table]);

    const re = new RegExp(`\\n\\s{6}${table}: \\{[\\s\\S]*?Row: \\{([\\s\\S]*?)\\n\\s{8}\\}`);
    const m = dbTypesSrc.match(re);
    if (!m) {
      errors.push(`database.types.ts missing table ${table}`);
    } else {
      const dbTypeCols = new Set(
        [...m[1].matchAll(/^\s{10}([a-z0-9_]+):/gm)]
          .map((x) => x[1])
          .filter((c) => c !== 'sync_seq'),
      );
      for (const c of serverCols) {
        if (!dbTypeCols.has(c))
          errors.push(`${table}.${c} in generatedSchema missing from database.types.ts`);
      }
      for (const c of dbTypeCols) {
        if (!serverCols.has(c))
          errors.push(`${table}.${c} in database.types.ts missing from generatedSchema`);
      }
    }

    for (const field of DEXIE_FIELDS_BY_TABLE[table] ?? []) {
      if (localOnly.has(field)) continue;
      const mapped = mapClientFieldToServerColumn(table, field);
      if (!serverCols.has(mapped)) {
        errors.push(
          `Dexie ${table}.${field} -> ${mapped} is not in server columns or LOCAL_ONLY_FIELDS`,
        );
      }
    }
  }

  // 2. Compare against live/local Postgres information_schema if reachable
  const client = new Client({ connectionString: DATABASE_URL });
  try {
    await client.connect();
    const { rows } = await client.query(
      `SELECT table_name, column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [SYNCED_TABLES],
    );
    const pgColsByTable = new Map();
    for (const r of rows) {
      if (r.column_name === 'sync_seq') continue;
      if (!pgColsByTable.has(r.table_name)) pgColsByTable.set(r.table_name, new Set());
      pgColsByTable.get(r.table_name).add(r.column_name);
    }
    for (const table of SYNCED_TABLES) {
      const pgCols = pgColsByTable.get(table) ?? new Set();
      const genCols = new Set(SERVER_TABLE_COLUMNS[table]);
      for (const c of pgCols) {
        if (!genCols.has(c)) errors.push(`Postgres ${table}.${c} missing from generatedSchema`);
      }
      for (const c of genCols) {
        if (!pgCols.has(c)) errors.push(`generatedSchema ${table}.${c} missing from Postgres`);
      }
    }
  } finally {
    await client.end().catch(() => undefined);
  }

  if (errors.length > 0) {
    console.error('SCHEMA_AUDIT_FAILED:');
    for (const e of errors) console.error(' -', e);
    process.exit(1);
  }

  console.log(
    `SCHEMA_AUDIT_PASSED: ${SYNCED_TABLES.length} synced tables verified across Postgres, database.types.ts, generatedSchema, and Dexie.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
