import { pino, type Logger } from 'pino';

export function createLogger(level = 'warn'): Logger {
  return pino({
    level,
    redact: {
      paths: [
        '*.phone',
        '*.to_phone',
        '*.pairing_phone',
        '*.pairing_code',
        '*.qr_data',
        '*.otp',
        '*.code',
        '*.token',
        '*.key',
        '*.value',
        '*.body',
        '*.text',
        'authorization',
      ],
      censor: '[REDACTED]',
    },
  });
}
