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

if (hasError) {
  process.exit(1);
}

