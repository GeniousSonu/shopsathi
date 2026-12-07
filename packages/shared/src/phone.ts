import { parsePhoneNumberFromString } from 'libphonenumber-js';

/**
 * Normalizes an Indian mobile number to E.164 (`+91XXXXXXXXXX`).
 * Returns null if the number is not a valid Indian mobile number (10 digits starting with 6-9).
 */
export function normalizeIndianPhone(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const parsed = parsePhoneNumberFromString(trimmed, 'IN');
  if (!parsed || !parsed.isValid() || parsed.country !== 'IN') {
    return null;
  }

  const national = parsed.nationalNumber;
  if (!/^[6-9]\d{9}$/.test(national)) {
    return null;
  }

  return `+91${national}`;
}

/**
 * Strips leading `+` for WhatsApp/Baileys JID and pairing code APIs.
 */
export function toWaDigits(e164: string): string {
  return e164.replace(/\D/g, '');
}

/**
 * Masks a phone number for logs and UI status views (`+91XXXXXX1234`).
 */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '******';
  const last4 = digits.slice(-4);
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91XXXXXX${last4}`;
  }
  if (digits.length === 10) {
    return `+91XXXXXX${last4}`;
  }
  return `+${'X'.repeat(Math.max(4, digits.length - 4))}${last4}`;
}

