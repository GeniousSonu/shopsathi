import fs from 'node:fs';
import path from 'node:path';

const LOCALES_DIR = path.resolve(process.cwd(), 'apps/web/src/locales');
const LANGUAGES = ['en', 'hi', 'bn', 'or'];

function flattenKeys(obj, prefix = '') {
  const keys = [];
  for (const [k, v] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...flattenKeys(v, fullKey));
    } else {
      keys.push(fullKey);
    }
  }
  return keys;
}

const enPath = path.join(LOCALES_DIR, 'en.json');
const enData = JSON.parse(fs.readFileSync(enPath, 'utf8'));
const enKeys = new Set(flattenKeys(enData));

let hasError = false;

for (const lang of LANGUAGES) {
  if (lang === 'en') continue;
  const filePath = path.join(LOCALES_DIR, `${lang}.json`);
  if (!fs.existsSync(filePath)) {
    console.error(`Missing locale file: ${filePath}`);
    hasError = true;
    continue;
  }
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const keys = new Set(flattenKeys(data));
  const missing = [...enKeys].filter((k) => !keys.has(k));
  const extra = [...keys].filter((k) => !enKeys.has(k));

  if (missing.length > 0) {
    console.error(`[${lang}] Missing keys (${missing.length}):`, missing.join(', '));
    hasError = true;
  }
  if (extra.length > 0) {
    console.warn(`[${lang}] Extra keys (${extra.length}):`, extra.join(', '));
  }
  if (missing.length === 0) {
    console.log(`[${lang}] 100% key coverage (${enKeys.size}/${enKeys.size})`);
  }
}

// Keys referenced by the app but absent from en.json render as the raw key on screen
// (e.g. "businesses.add"). Comparing hi/bn/or against en cannot catch that, so scan the
// source for t('...') calls and require every one of them to be defined.
const SRC_DIR = path.resolve(process.cwd(), 'apps/web/src');

function collectSourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectSourceFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name)) out.push(full);
  }
  return out;
}

const usedKeys = new Map();
const callPattern = /\bt\(\s*'([A-Za-z0-9_.]+)'/g;
for (const file of collectSourceFiles(SRC_DIR)) {
  const source = fs.readFileSync(file, 'utf8');
  let match;
  while ((match = callPattern.exec(source)) !== null) {
    const rel = path.relative(process.cwd(), file);
    if (!usedKeys.has(match[1])) usedKeys.set(match[1], new Set());
    usedKeys.get(match[1]).add(rel);
  }
}

const undefinedKeys = [...usedKeys.keys()]
  .filter((k) => !enKeys.has(k) && !enKeys.has(`${k}_one`) && !enKeys.has(`${k}_other`))
  .sort();
if (undefinedKeys.length > 0) {
  console.error(`[en] Keys used in code but not defined (${undefinedKeys.length}):`);
  for (const key of undefinedKeys) {
    console.error(`  ${key} -> ${[...usedKeys.get(key)].join(', ')}`);
  }
  hasError = true;
} else {
  console.log(`[en] All ${usedKeys.size} keys used in code are defined`);
}

if (hasError) {
  process.exit(1);
}
