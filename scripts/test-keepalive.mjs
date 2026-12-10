#!/usr/bin/env node
/**
 * Contract test for `infra/keepalive-worker`.
 *
 * The Worker carries two scheduled jobs that nothing else in the test suite covers:
 *   1. the `/auth/v1/health` ping that stops the Supabase free tier pausing the project;
 *   2. the daily `image_cleanup` call that reclaims orphaned product photos and credits
 *      the freed bytes back to `storage_usage` (see `docs/decisions.md`).
 *
 * Both are fire-and-forget in production, so a silent regression would go unnoticed until
 * a shop could no longer upload a photo. This stands up a stub that mirrors the real
 * endpoints' contracts and asserts the Worker calls them correctly and degrades safely.
 *
 * Run: pnpm test:keepalive
 */
import http from 'node:http';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const WORKER_PATH = path.resolve(process.cwd(), 'infra/keepalive-worker/src/index.ts');
const worker = (await import(pathToFileURL(WORKER_PATH).href)).default;

const SECRET = 'test-cleanup-secret';
const calls = [];

// Mirrors the real contracts: GoTrue health, and image_cleanup's method + shared-secret
// checks as implemented in supabase/functions/image_cleanup/index.ts.
const server = http.createServer((req, res) => {
  calls.push({ method: req.method, url: req.url, headers: req.headers });
  if (req.url === '/auth/v1/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end('{"description":"GoTrue is a user registration and authentication API"}');
  }
  if (req.url === '/functions/v1/image_cleanup') {
    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json' });
      return res.end('{"error":"Method not allowed"}');
    }
    if (req.headers['x-cleanup-secret'] !== SECRET) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      return res.end('{"error":"Forbidden"}');
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end('{"deletedCount":4,"orgsAdjusted":2}');
  }
  res.writeHead(404);
  res.end();
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

let failures = 0;
function check(name, condition, detail) {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${name}${detail === undefined ? '' : ` -> ${JSON.stringify(detail)}`}`);
  }
}

async function run(env) {
  calls.length = 0;
  const res = await worker.fetch(new Request('http://keepalive/'), env);
  return { status: res.status, body: await res.json(), calls: [...calls] };
}

console.log('keepalive worker: both scheduled jobs run when configured');
{
  const r = await run({
    SUPABASE_URL: base,
    SUPABASE_ANON_KEY: 'anon',
    IMAGE_CLEANUP_SECRET: SECRET,
  });
  const cleanup = r.calls.find((c) => c.url === '/functions/v1/image_cleanup');
  check('responds 200', r.status === 200, r.status);
  check(
    'health pinged',
    r.calls.some((c) => c.url === '/auth/v1/health'),
  );
  check('keepalive ok', r.body.keepalive.ok === true, r.body.keepalive);
  check('image_cleanup called', Boolean(cleanup));
  check('image_cleanup uses POST', cleanup?.method === 'POST', cleanup?.method);
  check('image_cleanup sends shared secret', cleanup?.headers['x-cleanup-secret'] === SECRET);
  check('image_cleanup sends apikey', cleanup?.headers.apikey === 'anon');
  check('cleanup ok', r.body.cleanup.ok === true, r.body.cleanup);
}

console.log('keepalive worker: no secret configured skips cleanup but keeps the ping');
{
  const r = await run({ SUPABASE_URL: base, SUPABASE_ANON_KEY: 'anon' });
  check('responds 200', r.status === 200, r.status);
  check('keepalive still ok', r.body.keepalive.ok === true);
  check('cleanup skipped', r.body.cleanup.skipped === 'missing_secret', r.body.cleanup);
  check('no cleanup request sent', !r.calls.some((c) => c.url.includes('image_cleanup')));
}

console.log('keepalive worker: a rejected cleanup never breaks the keep-alive ping');
{
  const r = await run({
    SUPABASE_URL: base,
    SUPABASE_ANON_KEY: 'anon',
    IMAGE_CLEANUP_SECRET: 'wrong-secret',
  });
  check('responds 200 (ping drives status)', r.status === 200, r.status);
  check('keepalive ok', r.body.keepalive.ok === true);
  check('cleanup reports 403', r.body.cleanup.status === 403, r.body.cleanup);
}

console.log('keepalive worker: missing env skips both jobs without a network call');
{
  const r = await run({});
  check('responds 502', r.status === 502, r.status);
  check('keepalive missing_env', r.body.keepalive.skipped === 'missing_env');
  check('cleanup missing_env', r.body.cleanup.skipped === 'missing_env');
  check('no requests attempted', r.calls.length === 0, r.calls.length);
}

console.log('keepalive worker: an unreachable Supabase fails soft, scheduled() resolves');
{
  const env = {
    SUPABASE_URL: 'http://127.0.0.1:1',
    SUPABASE_ANON_KEY: 'anon',
    IMAGE_CLEANUP_SECRET: SECRET,
  };
  let thrown = null;
  try {
    await worker.scheduled(null, env);
  } catch (err) {
    thrown = err;
  }
  check('scheduled() does not reject', thrown === null, thrown?.message);
  const r = await run(env);
  check('responds 502', r.status === 502, r.status);
  check('keepalive failed soft', r.body.keepalive.ok === false);
  check('cleanup attempted and failed soft', r.body.cleanup.ok === false);
}

server.close();

if (failures > 0) {
  console.error(`\nkeepalive worker: ${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nkeepalive worker: all checks passed (ping + image_cleanup cron verified)');
