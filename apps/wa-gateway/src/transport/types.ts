export type TransportConnectionState = 'connecting' | 'open' | 'close';

export type TransportMessageStatus = 'sent' | 'delivered' | 'read';

export type TransportEvent =
  | { type: 'qr'; qr: string }
  | {
      type: 'connection';
      state: TransportConnectionState;
      statusCode?: number;
      isLoggedOut?: boolean;
      isRestartRequired?: boolean;
      selfPhoneE164?: string;
    }
  | { type: 'message_status'; messageId: string; status: TransportMessageStatus }
  | { type: 'incoming_text'; remoteJid: string; altJid?: string; text: string };

export interface NumberCheckResult {
  exists: boolean;
  jid?: string;
  lid?: string;
}

export interface SendTextResult {
  messageId: string;
}

export interface WhatsAppTransport {
  connect(sessionId: string): Promise<void>;
  disconnect(): Promise<void>;
  requestPairingCode(phoneDigits: string): Promise<string>;
  checkNumber(e164: string): Promise<NumberCheckResult>;
  sendText(jid: string, text: string): Promise<SendTextResult>;
  isConnected(): boolean;
  onEvent(handler: (event: TransportEvent) => void | Promise<void>): () => void;
}
