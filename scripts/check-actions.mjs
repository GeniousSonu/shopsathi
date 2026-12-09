import fs from 'node:fs';
import path from 'node:path';

const featuresDir = path.resolve(process.cwd(), 'apps/web/src/features');
const errors = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.tsx')) checkFile(full);
  }
}

function checkFile(filePath) {
  const src = fs.readFileSync(filePath, 'utf8');
  const rel = path.relative(process.cwd(), filePath);
  // Disallow empty catch blocks in feature UI components (silent failure)
  if (/catch\s*(\([^)]*\))?\s*\{\s*(\/\/[^\n]*)?\s*\}/.test(src)) {
    errors.push(`${rel}: contains empty catch block that silently swallows errors`);
  }
}

walk(featuresDir);

if (errors.length > 0) {
  console.error('ACTION_CHECK_FAILED:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}
console.log('ACTION_CHECK_PASSED: no silent catch blocks in feature UI components');

