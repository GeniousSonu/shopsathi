import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = process.cwd();
const allowlistPath = path.join(root, 'scripts/brand-allowlist.json');
const allowlist = JSON.parse(fs.readFileSync(allowlistPath, 'utf8'));
const allowedFiles = new Set((allowlist.allowFiles ?? []).map((e) => e.path));

const BANNED_RE =
  /(shop[-_ ]?sathi|shopsathi|शॉप\s*साथी|शॉपसाथी|শপ\s*সাথী|শপসাথী|ଶପ\s*ସାଥୀ|ଶପସାଥୀ)/i;
const MISCASED_RE = /\b(TilliVo|Tilivo|tillivo\s+app)\b/;
const UPPER_UI_RE = /\bTILLIVO\b/;

const tracked = execSync('git ls-files', { encoding: 'utf8' })
  .split('\n')
  .map((s) => s.trim())
  .filter(Boolean);

const errors = [];

function checkContent(relPath, content) {
  if (allowedFiles.has(relPath)) return;

  if (BANNED_RE.test(content)) {
    errors.push(`[banned-old-name] ${relPath}`);
  }

  const isUiSource =
    (relPath.startsWith('apps/web/src/') && !relPath.includes('.test.')) ||
    relPath === 'apps/web/index.html';

  if (isUiSource) {
    if (MISCASED_RE.test(content)) {
      errors.push(`[miscased-brand] ${relPath}`);
    }
    if (UPPER_UI_RE.test(content)) {
      errors.push(`[uppercase-brand-in-ui] ${relPath}`);
    }
  }

  const isComponentOrLocale =
    (relPath.startsWith('apps/web/src/features/') ||
      relPath.startsWith('apps/web/src/pages/') ||
      relPath.startsWith('apps/web/src/components/') ||
      relPath.startsWith('apps/web/src/locales/')) &&
    !relPath.includes('.test.');

  if (isComponentOrLocale && /\bTillivo\b/.test(content)) {
    errors.push(`[hardcoded-brand-literal-use-BRAND-or-interpolation] ${relPath}`);
  }
}

for (const rel of tracked) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) continue;
  // Skip binary font/image files other than svg
  if (/\.(woff2?|png|jpg|jpeg|ico|webp)$/i.test(rel)) continue;
  const content = fs.readFileSync(full, 'utf8');
  checkContent(rel, content);
}

// Check built dist/ if present
const distDir = path.join(root, 'apps/web/dist');
if (fs.existsSync(distDir)) {
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(html|js|css|json|webmanifest|svg)$/i.test(entry.name)) {
        const content = fs.readFileSync(full, 'utf8');
        if (BANNED_RE.test(content)) {
          errors.push(`[banned-old-name-in-dist] ${path.relative(root, full)}`);
        }
      }
    }
  };
  walk(distDir);
}

if (errors.length > 0) {
  console.error('BRAND CHECK FAILED:\n' + errors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}

console.log(`BRAND_CHECK_PASSED: ${tracked.length} tracked files verified clean`);

