/**
 * Generates a time-ordered UUIDv7 string (RFC 9562) on the client device.
 */
export function generateUuidV7(nowMs = Date.now()): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  // 48-bit big-endian timestamp in milliseconds
  const ts = BigInt(nowMs);
  bytes[0] = Number((ts >> 40n) & 0xffn);
  bytes[1] = Number((ts >> 32n) & 0xffn);
  bytes[2] = Number((ts >> 24n) & 0xffn);
  bytes[3] = Number((ts >> 16n) & 0xffn);
  bytes[4] = Number((ts >> 8n) & 0xffn);
  bytes[5] = Number(ts & 0xffn);

  // Version 7 (0111)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  // Variant RFC 4122 (10)
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Formats an offline-safe bill number: {business_code}-{device_code}-{6-digit sequence}
 * Example: SHO-D1-000123 (PRD 6.2)
 */
export function formatBillNumber(
  businessCode: string,
  deviceCode: string,
  sequence: number,
): string {
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new RangeError(`Bill sequence must be a positive integer, got ${sequence}`);
  }
  const biz =
    businessCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '') || 'SHOP';
  const dev =
    deviceCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '') || 'D1';
  return `${biz}-${dev}-${String(sequence).padStart(6, '0')}`;
}
