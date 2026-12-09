export type BarcodeFormat =
  | 'ean_13'
  | 'ean_8'
  | 'upc_a'
  | 'upc_e'
  | 'code_128'
  | 'code_39'
  | 'itf'
  | 'qr_code'
  | 'data_matrix'
  | 'unknown';

const SYMBOLOGY_PREFIX_RE = /^\](?:C1|E0|E4|d2|Q3|I1|A0)/;

function stripControlAndZeroWidth(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (
      code <= 0x1f ||
      code === 0x7f ||
      (code >= 0x200b && code <= 0x200d) ||
      code === 0xfeff
    ) {
      continue;
    }
    out += input[i];
  }
  return out;
}

/**
 * Normalizes a scanned or typed barcode into a canonical lookup key (`variants.barcode_norm`).
 * - Strips control characters, zero-width spaces, and AIM symbology prefixes (`]C1`, `]E0`, etc.)
 * - Trims whitespace
 * - For numeric EAN/UPC/ITF codes (possibly with spaces or hyphens), strips separators
 */
export function normalizeBarcode(raw: string): string {
  if (!raw) return '';
  let s = stripControlAndZeroWidth(raw).trim();
  s = s.replace(SYMBOLOGY_PREFIX_RE, '').trim();
  if (!s) return '';

  const compact = s.replace(/[\s-]+/g, '');
  if (/^\d{6,14}$/.test(compact)) {
    return compact;
  }
  return s.replace(/\s+/g, ' ');
}

/**
 * Returns all equivalent barcode lookup candidates in priority order
 * (e.g. UPC-A 12-digit <-> EAN-13 13-digit with leading 0, GTIN-14 -> EAN-13).
 */
export function barcodeCandidates(raw: string): string[] {
  const norm = normalizeBarcode(raw);
  if (!norm) return [];
  const out = new Set<string>([norm]);

  if (/^\d+$/.test(norm)) {
    if (norm.length === 12) {
      out.add(`0${norm}`);
    } else if (norm.length === 13 && norm.startsWith('0')) {
      out.add(norm.slice(1));
    } else if (norm.length === 14 && norm.startsWith('0')) {
      const ean13 = norm.slice(1);
      out.add(ean13);
      if (ean13.startsWith('0')) {
        out.add(ean13.slice(1));
      }
    }
  } else {
    const trimmedRaw = stripControlAndZeroWidth(raw).trim();
    if (trimmedRaw) out.add(trimmedRaw);
    out.add(norm.toUpperCase());
  }

  return Array.from(out);
}

/**
 * Computes GS1 Mod-10 check digit for EAN-8, UPC-A (12), EAN-13 (13), or GTIN-14 (14).
 */
export function computeGs1CheckDigit(bodyDigits: string): number {
  let sum = 0;
  // Weight alternates 3, 1 from right to left (closest to check digit has weight 3)
  for (let i = bodyDigits.length - 1, pos = 0; i >= 0; i--, pos++) {
    const d = bodyDigits.charCodeAt(i) - 48;
    sum += pos % 2 === 0 ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidGs1Checksum(digits: string): boolean {
  if (!/^\d+$/.test(digits) || digits.length < 8) return false;
  // Reject all-zero codes (e.g. 0000000000000) which pass mod-10 mathematically
  if (/^0+$/.test(digits)) return false;
  const body = digits.slice(0, -1);
  const check = digits.charCodeAt(digits.length - 1) - 48;
  return computeGs1CheckDigit(body) === check;
}

export function isValidBarcodeChecksum(code: string, format?: string): boolean {
  const norm = normalizeBarcode(code);
  if (!norm) return false;
  const fmt = (format ?? '').toLowerCase();

  if (fmt === 'ean_13' || fmt === 'ean-13') {
    return /^\d{13}$/.test(norm) && isValidGs1Checksum(norm);
  }
  if (fmt === 'ean_8' || fmt === 'ean-8') {
    return /^\d{8}$/.test(norm) && isValidGs1Checksum(norm);
  }
  if (fmt === 'upc_a' || fmt === 'upc-a') {
    return /^\d{12}$/.test(norm) && isValidGs1Checksum(norm);
  }
  if (fmt === 'upc_e' || fmt === 'upc-e') {
    return /^\d{6,8}$/.test(norm);
  }
  if (fmt === 'itf') {
    if (!/^\d{6,}$/.test(norm) || norm.length % 2 !== 0) return false;
    if (norm.length === 14) return isValidGs1Checksum(norm);
    return true;
  }

  // If format is unknown/omitted and code is 8/12/13/14 digits, enforce GS1 checksum
  if (!fmt || fmt === 'unknown') {
    if (/^\d{8}$/.test(norm) || /^\d{12}$/.test(norm) || /^\d{13}$/.test(norm) || /^\d{14}$/.test(norm)) {
      return isValidGs1Checksum(norm);
    }
  }

  return norm.length >= 2 && norm.length <= 128;
}

/**
 * Symbologies without a strong mathematical check digit require 2 identical reads
 * within 400ms to prevent supermarket misreads.
 */
export function requiresTwoReadConfirm(format?: string): boolean {
  const fmt = (format ?? '').toLowerCase();
  if (
    fmt === 'ean_13' ||
    fmt === 'ean-13' ||
    fmt === 'ean_8' ||
    fmt === 'ean-8' ||
    fmt === 'upc_a' ||
    fmt === 'upc-a' ||
    fmt === 'upc_e' ||
    fmt === 'upc-e'
  ) {
    return false;
  }
  return true;
}

export type NonProductQrKind = 'upi' | 'url' | 'wifi';

/**
 * Detects non-product QR payloads (UPI payment links, website URLs, Wi-Fi config)
 * so the scanner does not treat them as product barcodes.
 */
export function classifyNonProductQr(raw: string): NonProductQrKind | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^upi:\/\/pay\b/i.test(s)) return 'upi';
  if (/^https?:\/\//i.test(s)) return 'url';
  if (/^WIFI:/i.test(s)) return 'wifi';
  return null;
}

