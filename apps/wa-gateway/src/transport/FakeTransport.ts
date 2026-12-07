import { toWaDigits } from '@shopsathi/shared';
import type {
  NumberCheckResult,
  SendTextResult,
  TransportEvent,
  WhatsAppTransport,
} from './types.js';

export class FakeTransport implements WhatsAppTransport {
  private connected = false;
  private handlers = new Set<(event: TransportEvent) => void | Promise<void>>();
  public sentMessages: Array<{ jid: string; text: string; messageId: string }> = [];
  public registeredNumbers = new Map<string, { jid: string; lid?: string }>();
  public nextSendError: Error | null = null;
  public pairingCode = '12345678';
  private msgSeq = 0;

  async connect(_sessionId: string): Promise<void> {
    await this.emit({ type: 'connection', state: 'connecting' });
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    await this.emit({ type: 'connection', state: 'close' });
  }

  async requestPairingCode(_phoneDigits: string): Promise<string> {
    return this.pairingCode;
  }

  async checkNumber(e164: string): Promise<NumberCheckResult> {
    const digits = toWaDigits(e164);
    const custom = this.registeredNumbers.get(e164);
    if (custom) {
      return { exists: true, jid: custom.jid, lid: custom.lid };
    }
    if (this.registeredNumbers.size > 0) {
      return { exists: false };
    }
    return { exists: true, jid: `${digits}@s.whatsapp.net` };
  }

  async sendText(jid: string, text: string): Promise<SendTextResult> {
    if (!this.connected) {
      throw new Error('Transport not connected');
    }
    if (this.nextSendError) {
      const err = this.nextSendError;
      this.nextSendError = null;
      throw err;
    }
    const messageId = `fake-msg-${++this.msgSeq}`;
    this.sentMessages.push({ jid, text, messageId });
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

  // Test helpers
  async simulateOpen(selfPhoneE164 = '+919999900001'): Promise<void> {
    this.connected = true;
    await this.emit({ type: 'connection', state: 'open', selfPhoneE164 });
  }

  async simulateQr(qr = 'fake-qr-data'): Promise<void> {
    await this.emit({ type: 'qr', qr });
  }

  async simulateClose(opts: { isLoggedOut?: boolean; isRestartRequired?: boolean } = {}): Promise<void> {
    this.connected = false;
    await this.emit({
      type: 'connection',
      state: 'close',
      isLoggedOut: opts.isLoggedOut,
      isRestartRequired: opts.isRestartRequired,
    });
  }

  async simulateMessageStatus(messageId: string, status: 'sent' | 'delivered' | 'read'): Promise<void> {
    await this.emit({ type: 'message_status', messageId, status });
  }

  async simulateIncomingText(remoteJid: string, text: string, altJid?: string): Promise<void> {
    await this.emit({ type: 'incoming_text', remoteJid, altJid, text });
  }

  private async emit(event: TransportEvent): Promise<void> {
    for (const h of this.handlers) {
      await h(event);
    }
  }
}
