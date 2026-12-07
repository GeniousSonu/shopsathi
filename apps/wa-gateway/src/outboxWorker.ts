import {
  OUTBOX_MAX_ATTEMPTS,
  canSendJob,
  effectiveDailyCap,
  maskPhone,
  nextCircuitBreakerState,
  nextRetryDelayMs,
  normalizeIndianPhone,
  renderWaTemplate,
} from '@shopsathi/shared';
import type { Logger } from 'pino';
import type { SessionManager } from './sessionManager.js';
import type { GatewayStore, WaOutboxRow } from './store.js';

const JID_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export class OutboxWorker {
  private lastSendBySession = new Map<string, number>();
  private inFlight = false;

  constructor(
    private readonly store: GatewayStore,
    private readonly sessionManager: SessionManager,
    private readonly logger: Logger,
    private readonly options: {
      gatewayId: string;
      globalKillSwitch: boolean;
      minDelayMs?: number;
      maxDelayMs?: number;
    },
  ) {}

  isBusy(): boolean {
    return this.inFlight;
  }

  async processBatch(limit = 10): Promise<number> {
    if (this.options.globalKillSwitch) return 0;
    this.inFlight = true;
    try {
      const jobs = await this.store.claimOutbox(this.options.gatewayId, limit);
      for (const job of jobs) {
        await this.processJob(job);
      }
      return jobs.length;
    } finally {
      this.inFlight = false;
    }
  }

  private async processJob(job: WaOutboxRow): Promise<void> {
    const e164 = normalizeIndianPhone(job.to_phone);
    if (!e164) {
      await this.markPermanentFailure(job, 'invalid_phone');
      return;
    }

    const session =
      this.sessionManager.findSessionByScope(job.scope, job.org_id) ??
      (await this.loadFallbackSession(job));

    if (!session) {
      await this.scheduleRetryOrFail(job, 'session_unavailable');
      return;
    }

    const transport = this.sessionManager.getTransportForSession(session.id);
    if (!transport || !transport.isConnected()) {
      await this.scheduleRetryOrFail(job, 'transport_disconnected');
      return;
    }

    const hourAgoIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const [hourCounts, dayCounts, optedOut, hasConsent] = await Promise.all([
      this.store.countSentSince(job.org_id, job.scope, hourAgoIso),
      this.store.countSentSince(job.org_id, job.scope, dayStart.toISOString()),
      job.org_id ? this.store.isOptedOut(job.org_id, e164) : Promise.resolve(false),
      job.org_id ? this.store.hasCustomerConsent(job.org_id, e164) : Promise.resolve(true),
    ]);

    const dailyCap = effectiveDailyCap(Date.parse(session.created_at), session.daily_cap);
    const gate = canSendJob({
      kind: job.kind,
      sessionStatus: session.status,
      killSwitch: this.options.globalKillSwitch || session.kill_switch,
      optedOut,
      hasConsent,
      marketingEnabled: Boolean(session.settings?.marketing),
      sentLastHour: hourCounts.total,
      sentToday: dayCounts.total,
      campaignsToday: dayCounts.campaigns,
      hourlyCap: session.hourly_cap,
      effectiveDailyCap: dailyCap,
    });

    if (!gate.allowed) {
      if (
        gate.reason === 'opted_out' ||
        gate.reason === 'no_consent' ||
        gate.reason === 'marketing_disabled'
      ) {
        await this.markPermanentFailure(job, gate.reason);
      } else {
        await this.scheduleRetryOrFail(job, gate.reason ?? 'rate_limited');
      }
      return;
    }

    // Per-session jitter 2-6 seconds
    await this.applySessionDelay(session.id);

    // Resolve JID/LID with 24h cache
    const resolved = await this.resolveRecipient(e164, transport);
    if (!resolved.exists || !resolved.targetJid) {
      await this.markPermanentFailure(job, 'not_on_whatsapp');
      return;
    }

    const body = renderWaTemplate(job.template_key, job.lang, job.params);

    try {
      const { messageId } = await transport.sendText(resolved.targetJid, body);
      const sentAt = new Date().toISOString();
      await this.store.updateOutbox(job.id, {
        status: 'sent',
        provider_message_id: messageId,
        sent_at: sentAt,
        error_code: null,
      });
      await this.store.insertMessageLog({
        outbox_id: job.id,
        org_id: job.org_id,
        kind: job.kind,
        masked_phone: maskPhone(e164),
        status: 'sent',
        sent_at: sentAt,
      });

      const cb = nextCircuitBreakerState(session.consecutive_failures, true);
      if (session.consecutive_failures !== cb.consecutiveFailures) {
        session.consecutive_failures = cb.consecutiveFailures;
        await this.store.updateSession(session.id, {
          consecutive_failures: cb.consecutiveFailures,
        });
      }
    } catch (err) {
      const errorCode = err instanceof Error ? err.message.slice(0, 64) : 'send_error';
      this.logger.warn(
        { outboxId: job.id, maskedPhone: maskPhone(e164), errorCode },
        'WA send failed',
      );

      const cb = nextCircuitBreakerState(session.consecutive_failures, false);
      session.consecutive_failures = cb.consecutiveFailures;
      if (cb.shouldPause) {
        session.status = 'paused';
        await this.store.updateSession(session.id, {
          status: 'paused',
          consecutive_failures: cb.consecutiveFailures,
          last_error: 'circuit_breaker',
        });
        if (session.org_id) {
          await this.store.enqueueOwnerAlert(
            session.org_id,
            'WhatsApp sending paused after 5 consecutive failures. Check Settings > WhatsApp.',
          );
        }
      } else {
        await this.store.updateSession(session.id, {
          consecutive_failures: cb.consecutiveFailures,
        });
      }

      await this.scheduleRetryOrFail(job, errorCode);
    }
  }

  private async loadFallbackSession(job: WaOutboxRow) {
    const sessions = await this.store.listActiveSessions(true, 50);
    return (
      sessions.find(
        (s) => s.scope === job.scope && (job.scope === 'platform' || s.org_id === job.org_id),
      ) ?? null
    );
  }

  private async resolveRecipient(
    e164: string,
    transport: {
      checkNumber: (e164: string) => Promise<{ exists: boolean; jid?: string; lid?: string }>;
    },
  ): Promise<{ exists: boolean; targetJid?: string }> {
    const cached = await this.store.getCachedJid(e164);
    if (cached && Date.now() - Date.parse(cached.checked_at) < JID_CACHE_TTL_MS) {
      return {
        exists: cached.exists_on_wa,
        targetJid: cached.jid ?? cached.lid ?? undefined,
      };
    }

    const res = await transport.checkNumber(e164);
    await this.store.upsertCachedJid({
      phone_e164: e164,
      exists_on_wa: res.exists,
      jid: res.jid ?? null,
      lid: res.lid ?? null,
      checked_at: new Date().toISOString(),
    });

    return {
      exists: res.exists,
      targetJid: res.jid ?? res.lid ?? undefined,
    };
  }

  private async applySessionDelay(sessionId: string): Promise<void> {
    const minMs = this.options.minDelayMs ?? 2000;
    const maxMs = this.options.maxDelayMs ?? 6000;
    if (maxMs <= 0) return;

    const last = this.lastSendBySession.get(sessionId) ?? 0;
    const targetGap = minMs + Math.floor(Math.random() * Math.max(1, maxMs - minMs));
    const waitMs = Math.max(0, last + targetGap - Date.now());
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, waitMs));
    }
    this.lastSendBySession.set(sessionId, Date.now());
  }

  private async markPermanentFailure(job: WaOutboxRow, errorCode: string): Promise<void> {
    await this.store.updateOutbox(job.id, {
      status: 'failed',
      error_code: errorCode,
    });
    await this.store.insertMessageLog({
      outbox_id: job.id,
      org_id: job.org_id,
      kind: job.kind,
      masked_phone: maskPhone(job.to_phone),
      status: 'failed',
      error_code: errorCode,
    });
  }

  private async scheduleRetryOrFail(job: WaOutboxRow, errorCode: string): Promise<void> {
    const nextAttempts = job.attempts + 1;
    if (nextAttempts >= OUTBOX_MAX_ATTEMPTS) {
      await this.markPermanentFailure(job, errorCode);
      return;
    }
    const nextAttemptAt = new Date(Date.now() + nextRetryDelayMs(nextAttempts)).toISOString();
    await this.store.updateOutbox(job.id, {
      status: 'queued',
      attempts: nextAttempts,
      next_attempt_at: nextAttemptAt,
      error_code: errorCode,
      claimed_by: null,
      claimed_at: null,
    });
  }
}
