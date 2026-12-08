import fs from 'node:fs';
import path from 'node:path';

function extractRef(url) {
  if (!url) return null;
  const m = url.match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/i);
  return m ? m[1] : null;
}

function readEnvUrl(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const text = fs.readFileSync(filePath, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^(?:VITE_)?SUPABASE_URL=(.+)$/);
    if (m && m[1]?.trim()) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  return null;
}

const root = process.cwd();
const webEnv = readEnvUrl(path.join(root, 'apps/web/.env.local'));
const workerToml = path.join(root, 'infra/keepalive-worker/wrangler.toml');
const workerText = fs.existsSync(workerToml) ? fs.readFileSync(workerToml, 'utf8') : '';
const workerMatch = workerText.match(/SUPABASE_URL\s*=\s*"([^"]+)"/);

const refs = [
  { name: 'apps/web/.env.local', ref: extractRef(webEnv) },
  { name: 'infra/keepalive-worker/wrangler.toml', ref: extractRef(workerMatch?.[1]) },
].filter((r) => r.ref !== null);

if (refs.length === 0) {
  console.error('CHECK_ENV_FAILED: No Supabase project refs found.');
  process.exit(1);
}

const unique = new Set(refs.map((r) => r.ref));
if (unique.size > 1) {
  console.error('CHECK_ENV_FAILED: Mismatched Supabase project refs:', refs);
  process.exit(1);
}

console.log(`CHECK_ENV_PASSED: All configured targets use project ref "${refs[0].ref}"`);

