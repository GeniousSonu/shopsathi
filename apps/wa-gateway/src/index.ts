import http from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { usePostgresAuthState } from './authState.js';
import { loadConfig } from './config.js';
import { createLogger } from './logger.js';
import { OutboxWorker } from './outboxWorker.js';
import { SessionManager } from './sessionManager.js';
import { SupabaseGatewayStore } from './store.js';
import { BaileysTransport } from './transport/BaileysTransport.js';

const VERSION = '0.1.0';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.LOG_LEVEL);

  const supabase = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const store = new SupabaseGatewayStore(supabase, config.OTP_HMAC_SECRET);
  const sessionManager = new SessionManager(
    store,
    () =>
      new BaileysTransport(
        (sessionId) => usePostgresAuthState(supabase, sessionId, config.WA_AUTH_ENC_KEY, logger),
        logger,
      ),
    logger,
    {
      includePlatform: config.WA_PLATFORM_SESSION_ENABLED,
      maxSessions: config.MAX_SESSIONS,
    },
  );

  const worker = new OutboxWorker(store, sessionManager, logger, {
    gatewayId: config.GATEWAY_ID,
    globalKillSwitch: config.WA_KILL_SWITCH,
  });

  let stopping = false;

  const beat = async () => {
    try {
      await store.upsertHeartbeat(config.GATEWAY_ID, VERSION, sessionManager.activeCount());
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : 'heartbeat failed' },
        'Heartbeat error',
      );
    }
  };

  await sessionManager.syncSessions();
  await beat();

  const sessionTimer = setInterval(() => {
    if (!stopping) void sessionManager.syncSessions();
  }, 10_000);

  const outboxTimer = setInterval(() => {
    if (!stopping && !worker.isBusy()) void worker.processBatch(10);
  }, 2_000);

  const heartbeatTimer = setInterval(() => {
    if (!stopping) void beat();
  }, 30_000);

  let healthServer: http.Server | null = null;
  if (config.HEALTH_PORT > 0) {
    healthServer = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({ ok: true, sessions: sessionManager.activeCount(), version: VERSION }),
      );
    });
    healthServer.listen(config.HEALTH_PORT, '127.0.0.1');
  }

  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    clearInterval(sessionTimer);
    clearInterval(outboxTimer);
    clearInterval(heartbeatTimer);

    // Wait briefly for in-flight send to finish
    const deadline = Date.now() + 10_000;
    while (worker.isBusy() && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }

    await sessionManager.shutdown();
    healthServer?.close();
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}

main().catch((err) => {
  console.error('wa-gateway fatal error:', err instanceof Error ? err.message : 'unknown');
  process.exit(1);
});
