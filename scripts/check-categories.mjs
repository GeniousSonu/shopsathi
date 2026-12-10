import fs from 'node:fs';
import path from 'node:path';

const targetDirs = [
  path.resolve(process.cwd(), 'apps/web/src'),
  path.resolve(process.cwd(), 'packages/shared/src'),
];

const allowedFiles = new Set([
  path.resolve(process.cwd(), 'packages/shared/src/categories.ts'),
  path.resolve(process.cwd(), 'packages/shared/src/labelParser.ts'),
]);

const HARDCODED_LIST_RE = /\[\s*['"]Men['"]\s*,\s*['"]Women['"]\s*,\s*['"]Kids['"]/;
const errors = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
      if (allowedFiles.has(full)) continue;
      const src = fs.readFileSync(full, 'utf8');
      if (HARDCODED_LIST_RE.test(src)) {
        errors.push(`${path.relative(process.cwd(), full)}: contains hardcoded category list`);
      }
    }
  }
}

for (const d of targetDirs) walk(d);

if (errors.length > 0) {
  console.error('CATEGORY_CHECK_FAILED:\n' + errors.join('\n'));
  process.exit(1);
}
console.log(
  'CATEGORY_CHECK_PASSED: starter category literals exist only in packages/shared/src/categories.ts',
);
