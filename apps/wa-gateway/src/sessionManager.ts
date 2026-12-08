import {
  BRAND,
  isOptOutMessage,
  maskPhone,
  normalizeIndianPhone,
  reconnectBackoffMs,
  renderWaTemplate,
  toWaDigits,
} from '@tillivo/shared';
import type { Logger } from 'pino';
import type { GatewayStore, WaSessionRow } from './store.js';
import type { TransportEvent, WhatsAppTransport } from './transport/types.js';

const PAIRING_TIMEOUT_MS = 3 * 60 * 1000;

interface ManagedSession {
  row: WaSessionRow;
  transport: WhatsAppTransport;
  unsubscribe: () => void;
  reconnectAttempt: number;
  pairingRequested: boolean;
  pairingTimer?: ReturnType<typeof setTimeout>;
  reconnectTimer?: ReturnType<typeof setTimeout>;
  stopped: boolean;
}

export class SessionManager {
  private sessions = new Map<string, ManagedSession>();
  private shuttingDown = false;

  constructor(
    private readonly store: GatewayStore,
    private readonly createTransport: (sessionId: string) => WhatsAppTransport,
    private readonly logger: Logger,
    private readonly options: {
      includePlatform: boolean;
      maxSessions: number;
      pairingTimeoutMs?: number;
    },
  ) {}

  async syncSessions(): Promise<void> {
    if (this.shuttingDown) return;
    const rows = await this.store.listActiveSessions(
      this.options.includePlatform,
      this.options.maxSessions,
    );
    const activeIds = new Set(rows.map((r) => r.id));

    // Stop sessions that are no longer active
    for (const [id] of this.sessions) {
      if (!activeIds.has(id)) {
        await this.stopSession(id);
      }
    }

    // Start or update active sessions
    for (const row of rows) {
      if (row.status === 'paused' || row.kill_switch) {
        if (this.sessions.has(row.id)) {
          await this.stopSession(row.id);
        }
        continue;
      }
      const existing = this.sessions.get(row.id);
      if (!existing) {
        await this.startSession(row);
      } else {
        existing.row = row;
      }
    }
  }

  getTransportForSession(sessionId: string): WhatsAppTransport | null {
    return this.sessions.get(sessionId)?.transport ?? null;
  }

  findSessionByScope(scope: 'org' | 'platform', orgId: string | null): WaSessionRow | null {
    for (const m of this.sessions.values()) {
      if (m.row.scope === scope && (scope === 'platform' || m.row.org_id === orgId)) {
        return m.row;
      }
    }
    return null;
  }

  activeCount(): number {
    return this.sessions.size;
  }

  async startSession(row: WaSessionRow): Promise<void> {
    const transport = this.createTransport(row.id);
    const managed: ManagedSession = {
      row,
      transport,
      unsubscribe: () => {},
      reconnectAttempt: 0,
      pairingRequested: false,
      stopped: false,
    };

    managed.unsubscribe = transport.onEvent((ev) => this.handleEvent(row.id, ev));
    this.sessions.set(row.id, managed);

    if (row.status === 'pairing') {
      const timeoutMs = this.options.pairingTimeoutMs ?? PAIRING_TIMEOUT_MS;
      managed.pairingTimer = setTimeout(() => {
        void this.handlePairingTimeout(row.id);
      }, timeoutMs);
    }

    await transport.connect(row.id);

    if (row.status === 'pairing' && row.pairing_phone && !managed.pairingRequested) {
      managed.pairingRequested = true;
      try {
        const code = await transport.requestPairingCode(toWaDigits(row.pairing_phone));
        const clean = code.replace(/[^A-Za-z0-9]/g, '');
        const formatted = clean.match(/.{1,4}/g)?.join('-') ?? code;
        await this.store.updateSession(row.id, { pairing_code: formatted });
      } catch (err) {
        this.logger.warn(
          { sessionId: row.id, err: err instanceof Error ? err.message : 'pairing failed' },
          'Pairing code request failed; QR fallback remains active',
        );
      }
    }
  }

  async stopSession(sessionId: string): Promise<void> {
    const managed = this.sessions.get(sessionId);
    if (!managed) return;
    managed.stopped = true;
    if (managed.pairingTimer) clearTimeout(managed.pairingTimer);
    if (managed.reconnectTimer) clearTimeout(managed.reconnectTimer);
    managed.unsubscribe();
    await managed.transport.disconnect();
    this.sessions.delete(sessionId);
  }

  async shutdown(): Promise<void> {
    this.shuttingDown = true;
    const ids = Array.from(this.sessions.keys());
    await Promise.all(ids.map((id) => this.stopSession(id)));
  }

  private async handlePairingTimeout(sessionId: string): Promise<void> {
    const managed = this.sessions.get(sessionId);
    if (!managed || managed.stopped || managed.transport.isConnected()) return;
    await this.store.updateSession(sessionId, {
      status: 'unlinked',
      pairing_code: null,
      qr_data: null,
      pairing_phone: null,
      last_error: 'pairing_timeout',
    });
    await this.stopSession(sessionId);
  }

  private async handleEvent(sessionId: string, ev: TransportEvent): Promise<void> {
    const managed = this.sessions.get(sessionId);
    if (!managed || managed.stopped) return;

    if (ev.type === 'qr') {
      await this.store.updateSession(sessionId, { qr_data: ev.qr });
      return;
    }

    if (ev.type === 'message_status') {
      await this.store.updateOutboxByProviderMessageId(ev.messageId, ev.status);
      return;
    }

    if (ev.type === 'incoming_text') {
      await this.handleIncomingText(managed, ev.remoteJid, ev.altJid, ev.text);
      return;
    }

    if (ev.type === 'connection') {
      if (ev.state === 'open') {
        managed.reconnectAttempt = 0;
        if (managed.pairingTimer) {
          clearTimeout(managed.pairingTimer);
          managed.pairingTimer = undefined;
        }
        const masked = ev.selfPhoneE164
          ? maskPhone(ev.selfPhoneE164)
          : (managed.row.phone_masked ??
            (managed.row.pairing_phone ? maskPhone(managed.row.pairing_phone) : null));

        const patch: Partial<WaSessionRow> = {
          status: 'connected',
          phone_masked: masked,
          pairing_phone: null,
          pairing_code: null,
          qr_data: null,
          last_connected_at: new Date().toISOString(),
          last_error: null,
          consecutive_failures: 0,
        };
        managed.row = { ...managed.row, ...patch };
        await this.store.updateSession(sessionId, patch);
        return;
      }

      if (ev.state === 'close') {
        if (ev.isLoggedOut) {
          await this.store.clearAuthState(sessionId);
          await this.store.updateSession(sessionId, {
            status: 'needs_relink',
            pairing_code: null,
            qr_data: null,
            last_error: 'logged_out',
          });
          if (managed.row.org_id) {
            await this.store.enqueueOwnerAlert(
              managed.row.org_id,
              'WhatsApp session logged out. Please relink in Settings > WhatsApp.',
            );
          }
          await this.stopSession(sessionId);
          return;
        }

        if (this.shuttingDown || managed.stopped) return;

        const delay = ev.isRestartRequired ? 500 : reconnectBackoffMs(managed.reconnectAttempt++);
        managed.reconnectTimer = setTimeout(() => {
          void this.reconnectSession(sessionId);
        }, delay);
      }
    }
  }

  private async reconnectSession(sessionId: string): Promise<void> {
    const managed = this.sessions.get(sessionId);
    if (!managed || managed.stopped || this.shuttingDown) return;
    try {
      await managed.transport.connect(sessionId);
    } catch (err) {
      this.logger.warn(
        { sessionId, err: err instanceof Error ? err.message : 'reconnect failed' },
        'Session reconnect attempt failed',
      );
      const delay = reconnectBackoffMs(managed.reconnectAttempt++);
      managed.reconnectTimer = setTimeout(() => {
        void this.reconnectSession(sessionId);
      }, delay);
    }
  }

  private async handleIncomingText(
    managed: ManagedSession,
    remoteJid: string,
    altJid: string | undefined,
    text: string,
  ): Promise<void> {
    if (!managed.row.org_id) return;
    if (!isOptOutMessage(text)) return;

    const candidateJid = remoteJid.endsWith('@s.whatsapp.net')
      ? remoteJid
      : altJid?.endsWith('@s.whatsapp.net')
        ? altJid
        : null;
    if (!candidateJid) return;

    const digits = candidateJid.split('@')[0] ?? '';
    const e164 = normalizeIndianPhone(digits);
    if (!e164) return;

    await this.store.recordOptOut(managed.row.org_id, e164);
    try {
      const reply = renderWaTemplate('optout_confirm', 'en', { shopName: BRAND.name });
      await managed.transport.sendText(remoteJid, reply);
    } catch {
      // ignore if confirmation send fails
    }
  }
}
