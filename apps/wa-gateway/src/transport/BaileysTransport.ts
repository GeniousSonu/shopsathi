import makeWASocket, {
  DisconnectReason,
  type WAMessageContent,
  type WAMessageKey,
  type WASocket,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import { toWaDigits } from '@shopsathi/shared';
import type { Logger } from 'pino';
import type { PostgresAuthState } from '../authState.js';
import type {
  NumberCheckResult,
  SendTextResult,
  TransportEvent,
  WhatsAppTransport,
} from './types.js';

export class BaileysTransport implements WhatsAppTransport {
  private sock: WASocket | null = null;
  private connected = false;
  private handlers = new Set<(event: TransportEvent) => void | Promise<void>>();
  private messageCache = new Map<string, WAMessageContent>();

  constructor(
    private readonly loadAuthState: (sessionId: string) => Promise<PostgresAuthState>,
    private readonly logger: Logger,
  ) {}

  async connect(sessionId: string): Promise<void> {
    const authState = await this.loadAuthState(sessionId);
    const quietLogger = this.logger.child({ component: 'baileys', sessionId }, { level: 'silent' });

    const sock = makeWASocket({
      auth: {
        creds: authState.creds,
        keys: authState.keys,
      },
      logger: quietLogger,
      markOnlineOnConnect: false,
      printQRInTerminal: false,
      browser: ['ShopSathi', 'Chrome', '1.0.0'],
      getMessage: async (key: WAMessageKey) => {
        if (!key.id) return undefined;
        return this.messageCache.get(key.id);
      },
    });

    this.sock = sock;

    sock.ev.on('creds.update', async () => {
      try {
        await authState.saveCreds();
      } catch (err) {
        this.logger.error({ err: err instanceof Error ? err.message : 'creds save failed' });
      }
    });

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;
      if (qr) {
        await this.emit({ type: 'qr', qr });
      }
      if (connection === 'connecting') {
        await this.emit({ type: 'connection', state: 'connecting' });
      } else if (connection === 'open') {
        this.connected = true;
        const meId = sock.user?.id;
        const selfDigits = meId ? meId.split(':')[0]?.split('@')[0] : undefined;
        const selfPhoneE164 = selfDigits && /^\d+$/.test(selfDigits) ? `+${selfDigits}` : undefined;
        await this.emit({ type: 'connection', state: 'open', selfPhoneE164 });
      } else if (connection === 'close') {
        this.connected = false;
        const statusCode = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode;
        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        const isRestartRequired = statusCode === DisconnectReason.restartRequired;
        await this.emit({
          type: 'connection',
          state: 'close',
          statusCode,
          isLoggedOut,
          isRestartRequired,
        });
      }
    });

    sock.ev.on('messages.update', async (updates) => {
      for (const { key, update } of updates) {
        if (!key.id || update.status == null) continue;
        // Baileys status: 2 = SERVER_ACK (sent), 3 = DELIVERY_ACK (delivered), 4 = READ
        if (update.status === 2) {
          await this.emit({ type: 'message_status', messageId: key.id, status: 'sent' });
        } else if (update.status === 3) {
          await this.emit({ type: 'message_status', messageId: key.id, status: 'delivered' });
        } else if (update.status >= 4) {
          await this.emit({ type: 'message_status', messageId: key.id, status: 'read' });
        }
      }
    });

    sock.ev.on('messages.upsert', async ({ messages }) => {
      for (const msg of messages) {
        if (msg.key.fromMe || !msg.message) continue;
        const remoteJid = msg.key.remoteJid ?? '';
        if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast') continue;

        const text =
          msg.message.conversation ??
          msg.message.extendedTextMessage?.text ??
          '';
        if (!text.trim()) continue;

        const altJid = (msg.key as { remoteJidAlt?: string }).remoteJidAlt;
        await this.emit({ type: 'incoming_text', remoteJid, altJid, text });
      }
    });
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    if (this.sock) {
      try {
        this.sock.end(undefined);
      } catch {
        // ignore close errors during shutdown
      }
      this.sock = null;
    }
  }

  async requestPairingCode(phoneDigits: string): Promise<string> {
    if (!this.sock) throw new Error('Socket not initialized');
    const clean = phoneDigits.replace(/\D/g, '');
    return this.sock.requestPairingCode(clean);
  }

  async checkNumber(e164: string): Promise<NumberCheckResult> {
    if (!this.sock || !this.connected) {
      throw new Error('Socket not connected');
    }
    const digits = toWaDigits(e164);
    const results = await this.sock.onWhatsApp(digits);
    const hit = results?.[0];
    if (!hit?.exists) {
      return { exists: false };
    }
    let lid: string | undefined;
    try {
      const resolvedLid = await this.sock.signalRepository?.lidMapping?.getLIDForPN(hit.jid);
      if (resolvedLid) lid = resolvedLid;
    } catch {
      // LID lookup is optional
    }
    return { exists: true, jid: hit.jid, lid };
  }

  async sendText(jid: string, text: string): Promise<SendTextResult> {
    if (!this.sock || !this.connected) {
      throw new Error('Socket not connected');
    }
    const sent = await this.sock.sendMessage(jid, { text });
    const messageId = sent?.key?.id ?? '';
    if (messageId && sent?.message) {
      this.cacheMessage(messageId, sent.message);
    }
    return { messageId };
  }

  isConnected(): boolean {
    return this.connected;
  }

  onEvent(handler: (event: TransportEvent) => void | Promise<void>): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  private cacheMessage(id: string, content: WAMessageContent): void {
    if (this.messageCache.size >= 500) {
      const oldest = this.messageCache.keys().next().value;
      if (oldest) this.messageCache.delete(oldest);
    }
    this.messageCache.set(id, content);
  }

  private async emit(event: TransportEvent): Promise<void> {
    for (const h of this.handlers) {
      await h(event);
    }
  }
}

