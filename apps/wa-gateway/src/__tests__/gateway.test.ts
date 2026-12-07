import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptAuthValue, encryptAuthValue } from '../crypto.js';
import { createLogger } from '../logger.js';
import { OutboxWorker } from '../outboxWorker.js';
import { SessionManager } from '../sessionManager.js';
import type { CachedJid, GatewayStore, WaOutboxRow, WaSessionRow } from '../store.js';
import { FakeTransport } from '../transport/FakeTransport.js';

class InMemoryGatewayStore implements GatewayStore {
  sessions = new Map<string, WaSessionRow>();
  authCleared: string[] = [];
  outbox = new Map<string, WaOutboxRow>();
  optOuts = new Set<string>();
  consentedPhones = new Set<string>();
  jidCache = new Map<string, CachedJid>();
  logs: Array<{
    outbox_id: string;
    masked_phone: string;
    status: string;
    error_code?: string | null;
  }> = [];
  ownerAlerts: Array<{ orgId: string; summary: string }> = [];
  heartbeats: Array<{ gatewayId: string; sessionCount: number }> = [];

  async listActiveSessions(includePlatform: boolean, limit: number): Promise<WaSessionRow[]> {
    return Array.from(this.sessions.values())
      .filter((s) => ['pairing', 'connected', 'paused'].includes(s.status))
      .filter((s) => includePlatform || s.scope === 'org')
      .slice(0, limit);
  }

  async getSessionById(sessionId: string): Promise<WaSessionRow | null> {
    return this.sessions.get(sessionId) ?? null;
  }

  async updateSession(sessionId: string, patch: Partial<WaSessionRow>): Promise<void> {
    const existing = this.sessions.get(sessionId);
    if (existing) {
      this.sessions.set(sessionId, { ...existing, ...patch });
    }
  }

  async clearAuthState(sessionId: string): Promise<void> {
    this.authCleared.push(sessionId);
  }

  async claimOutbox(_gatewayId: string, limit: number): Promise<WaOutboxRow[]> {
    const now = Date.now();
    const ready = Array.from(this.outbox.values())
      .filter((o) => o.status === 'queued' && Date.parse(o.next_attempt_at) <= now)
      .sort((a, b) => a.priority - b.priority || a.created_at.localeCompare(b.created_at))
      .slice(0, limit);
    for (const r of ready) {
      r.status = 'claimed';
    }
    return ready;
  }

  async updateOutbox(outboxId: string, patch: Record<string, unknown>): Promise<void> {
    const row = this.outbox.get(outboxId);
    if (row) {
      Object.assign(row, patch);
    }
  }

  async updateOutboxByProviderMessageId(
    providerMessageId: string,
    status: 'sent' | 'delivered' | 'read',
  ): Promise<void> {
    for (const row of this.outbox.values()) {
      if (row.provider_message_id === providerMessageId) {
        row.status = status;
      }
    }
  }

  async isOptedOut(orgId: string, e164: string): Promise<boolean> {
    return this.optOuts.has(`${orgId}:${e164}`);
  }

  async recordOptOut(orgId: string, e164: string): Promise<void> {
    this.optOuts.add(`${orgId}:${e164}`);
  }

  async hasCustomerConsent(orgId: string, e164: string): Promise<boolean> {
    return this.consentedPhones.has(`${orgId}:${e164}`);
  }

  async countSentSince(): Promise<{ total: number; campaigns: number }> {
    const sent = Array.from(this.outbox.values()).filter((o) =>
      ['sent', 'delivered', 'read'].includes(o.status),
    );
    return {
      total: sent.length,
      campaigns: sent.filter((s) => s.kind === 'campaign').length,
    };
  }

  async getCachedJid(e164: string): Promise<CachedJid | null> {
    return this.jidCache.get(e164) ?? null;
  }

  async upsertCachedJid(entry: CachedJid): Promise<void> {
    this.jidCache.set(entry.phone_e164, entry);
  }

  async insertMessageLog(entry: {
    outbox_id: string;
    org_id: string | null;
    kind: string;
    masked_phone: string;
    status: string;
    error_code?: string | null;
  }): Promise<void> {
    this.logs.push({
      outbox_id: entry.outbox_id,
      masked_phone: entry.masked_phone,
      status: entry.status,
      error_code: entry.error_code,
    });
  }

  async enqueueOwnerAlert(orgId: string, summary: string): Promise<void> {
    this.ownerAlerts.push({ orgId, summary });
  }

  async upsertHeartbeat(gatewayId: string, _version: string, sessionCount: number): Promise<void> {
    this.heartbeats.push({ gatewayId, sessionCount });
  }
}

function makeSession(overrides: Partial<WaSessionRow> = {}): WaSessionRow {
  return {
    id: 'sess-1',
    scope: 'org',
    org_id: 'org-1',
    status: 'pairing',
    phone_masked: null,
    pairing_phone: '+919876543210',
    pairing_code: null,
    qr_data: null,
    last_connected_at: null,
    last_error: null,
    hourly_cap: 60,
    daily_cap: 300,
    consecutive_failures: 0,
    kill_switch: false,
    settings: { auto_bill: true, marketing: false },
    created_at: new Date(Date.now() - 10 * 86_400_000).toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

describe('auth state encryption', () => {
  it('round-trips AES-256-GCM payloads and rejects tampering', () => {
    const key = crypto.randomBytes(32).toString('base64');
    const secret = JSON.stringify({ creds: { me: '919876543210@s.whatsapp.net' } });
    const enc = encryptAuthValue(secret, key);
    expect(enc).not.toContain('9876543210');
    expect(decryptAuthValue(enc, key)).toBe(secret);

    const tampered = enc.slice(0, -2) + 'AA';
    expect(() => decryptAuthValue(tampered, key)).toThrow();
  });
});

describe('SessionManager & OutboxWorker integration with FakeTransport', () => {
  const logger = createLogger('silent');

  it('links via pairing code, sends bill, tracks delivery, handles opt-out, and shuts down', async () => {
    const store = new InMemoryGatewayStore();
    store.sessions.set('sess-1', makeSession());
    store.consentedPhones.add('org-1:+919876500001');

    const transport = new FakeTransport();
    transport.registeredNumbers.set('+919876500001', {
      jid: '919876500001@s.whatsapp.net',
      lid: '1234567890@lid',
    });

    const mgr = new SessionManager(store, () => transport, logger, {
      includePlatform: false,
      maxSessions: 10,
    });
    const worker = new OutboxWorker(store, mgr, logger, {
      gatewayId: 'gw-test',
      globalKillSwitch: false,
      minDelayMs: 0,
      maxDelayMs: 0,
    });

    await mgr.syncSessions();
    expect(store.sessions.get('sess-1')?.pairing_code).toBe('1234-5678');

    await transport.simulateQr('qr-payload');
    expect(store.sessions.get('sess-1')?.qr_data).toBe('qr-payload');

    await transport.simulateOpen('+919876543210');
    const linked = store.sessions.get('sess-1')!;
    expect(linked.status).toBe('connected');
    expect(linked.phone_masked).toBe('+91XXXXXX3210');
    expect(linked.pairing_code).toBeNull();
    expect(linked.qr_data).toBeNull();

    // Enqueue bill
    store.outbox.set('job-1', {
      id: 'job-1',
      org_id: 'org-1',
      business_id: 'biz-1',
      scope: 'org',
      to_phone: '+919876500001',
      kind: 'bill',
      priority: 1,
      template_key: 'bill',
      params: {
        shopName: 'Uncle Shoes',
        billNo: 'SH1-001',
        total: '₹600',
        coinsLine: 'Coins: +10',
        billUrl: 'https://shopsathi-722.pages.dev/b/tok',
      },
      lang: 'en',
      status: 'queued',
      attempts: 0,
      next_attempt_at: new Date().toISOString(),
      provider_message_id: null,
      error_code: null,
      dedupe_key: 'bill-1',
      created_at: new Date().toISOString(),
    });

    await worker.processBatch(10);
    const job1 = store.outbox.get('job-1')!;
    expect(job1.status).toBe('sent');
    expect(job1.provider_message_id).toBe('fake-msg-1');
    expect(store.logs[0]?.masked_phone).toBe('+91XXXXXX0001');

    await transport.simulateMessageStatus('fake-msg-1', 'delivered');
    expect(store.outbox.get('job-1')?.status).toBe('delivered');

    // Incoming opt-out keyword via LID with altJid PN
    await transport.simulateIncomingText('99999@lid', 'STOP', '919876500001@s.whatsapp.net');
    expect(store.optOuts.has('org-1:+919876500001')).toBe(true);
    expect(transport.sentMessages.some((m) => m.text.includes('unsubscribed'))).toBe(true);

    await mgr.shutdown();
    expect(mgr.activeCount()).toBe(0);
  });

  it('handles not_on_whatsapp, circuit breaker (5 failures -> paused), and logged-out', async () => {
    const store = new InMemoryGatewayStore();
    store.sessions.set('sess-1', makeSession({ status: 'connected' }));
    store.consentedPhones.add('org-1:+919876500002');
    store.consentedPhones.add('org-1:+919876500003');

    const transport = new FakeTransport();
    transport.registeredNumbers.set('+919876500002', { jid: '919876500002@s.whatsapp.net' });
    // +919876500003 is NOT registered

    const mgr = new SessionManager(store, () => transport, logger, {
      includePlatform: false,
      maxSessions: 10,
    });
    const worker = new OutboxWorker(store, mgr, logger, {
      gatewayId: 'gw-test',
      globalKillSwitch: false,
      minDelayMs: 0,
      maxDelayMs: 0,
    });

    await mgr.syncSessions();
    await transport.simulateOpen('+919876543210');

    store.outbox.set('job-nowa', {
      id: 'job-nowa',
      org_id: 'org-1',
      business_id: 'biz-1',
      scope: 'org',
      to_phone: '+919876500003',
      kind: 'bill',
      priority: 1,
      template_key: 'bill',
      params: { shopName: 'S', billNo: '1', total: '10', coinsLine: '', billUrl: '' },
      lang: 'en',
      status: 'queued',
      attempts: 0,
      next_attempt_at: new Date().toISOString(),
      provider_message_id: null,
      error_code: null,
      dedupe_key: 'nowa-1',
      created_at: new Date().toISOString(),
    });

    await worker.processBatch(10);
    expect(store.outbox.get('job-nowa')?.status).toBe('failed');
    expect(store.outbox.get('job-nowa')?.error_code).toBe('not_on_whatsapp');

    // Simulate 5 consecutive send failures -> circuit breaker pauses session
    for (let i = 1; i <= 5; i++) {
      transport.nextSendError = new Error('network_blip');
      store.outbox.set(`job-fail-${i}`, {
        id: `job-fail-${i}`,
        org_id: 'org-1',
        business_id: 'biz-1',
        scope: 'org',
        to_phone: '+919876500002',
        kind: 'bill',
        priority: 1,
        template_key: 'bill',
        params: { shopName: 'S', billNo: String(i), total: '10', coinsLine: '', billUrl: '' },
        lang: 'en',
        status: 'queued',
        attempts: 0,
        next_attempt_at: new Date().toISOString(),
        provider_message_id: null,
        error_code: null,
        dedupe_key: `fail-${i}`,
        created_at: new Date().toISOString(),
      });
      await worker.processBatch(1);
    }

    expect(store.sessions.get('sess-1')?.status).toBe('paused');
    expect(store.sessions.get('sess-1')?.last_error).toBe('circuit_breaker');
    expect(store.ownerAlerts.length).toBeGreaterThan(0);

    // Simulate logged out on a fresh session -> needs_relink + auth wiped
    store.sessions.set('sess-2', makeSession({ id: 'sess-2', status: 'connected' }));
    await mgr.syncSessions();
    await transport.simulateClose({ isLoggedOut: true });
    expect(store.sessions.get('sess-2')?.status).toBe('needs_relink');
    expect(store.authCleared).toContain('sess-2');
  });
});
