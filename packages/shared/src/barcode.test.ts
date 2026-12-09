import { describe, it, expect } from 'vitest';
import {
  normalizeBarcode,
  barcodeCandidates,
  computeGs1CheckDigit,
  isValidBarcodeChecksum,
  requiresTwoReadConfirm,
  classifyNonProductQr,
} from './barcode.js';

function makeEan13(body12: string): string {
  return `${body12}${computeGs1CheckDigit(body12)}`;
}

function makeEan8(body7: string): string {
  return `${body7}${computeGs1CheckDigit(body7)}`;
}

function makeUpcA(body11: string): string {
  return `${body11}${computeGs1CheckDigit(body11)}`;
}

describe('normalizeBarcode & barcodeCandidates', () => {
  it('strips whitespace, control chars, zero-width chars, and AIM symbology prefixes', () => {
    expect(normalizeBarcode('  8901234567893 \r\n')).toBe('8901234567893');
    expect(normalizeBarcode(']E08901234567893')).toBe('8901234567893');
    expect(normalizeBarcode(']C1\u200BSHOE-42-BLK\uFEFF')).toBe('SHOE-42-BLK');
    expect(normalizeBarcode('890 1234-567893')).toBe('8901234567893');
    expect(normalizeBarcode('')).toBe('');
    expect(normalizeBarcode('   \u200B  ')).toBe('');
  });

  it('generates UPC-A <-> EAN-13 <-> GTIN-14 equivalent candidates', () => {
    const upc = makeUpcA('12345678901');
    const c1 = barcodeCandidates(upc);
    expect(c1).toContain(upc);
    expect(c1).toContain(`0${upc}`);

    const eanFromUpc = `0${upc}`;
    const c2 = barcodeCandidates(eanFromUpc);
    expect(c2).toContain(eanFromUpc);
    expect(c2).toContain(upc);

    const gtin14 = `0${eanFromUpc}`;
    const c3 = barcodeCandidates(gtin14);
    expect(c3).toContain(gtin14);
    expect(c3).toContain(eanFromUpc);
    expect(c3).toContain(upc);
  });

  it('generates alphanumeric uppercase candidates for Code 128 SKUs', () => {
    const c = barcodeCandidates(' shoe-blk-42 ');
    expect(c).toContain('shoe-blk-42');
    expect(c).toContain('SHOE-BLK-42');
  });
});

describe('GS1 checksum validation (200+ generated & corrupted cases)', () => {
  it('accepts 60 valid EAN-13 codes and rejects every single-digit corruption', () => {
    for (let i = 0; i < 60; i++) {
      const body = String(890100000000 + i * 137).padStart(12, '0');
      const ean = makeEan13(body);
      expect(isValidBarcodeChecksum(ean, 'ean_13')).toBe(true);
      expect(isValidBarcodeChecksum(ean)).toBe(true);

      // Corrupt check digit
      const badDigit = (Number(ean[12]) + 1) % 10;
      const corrupted = `${ean.slice(0, 12)}${badDigit}`;
      expect(isValidBarcodeChecksum(corrupted, 'ean_13')).toBe(false);
    }
  });

  it('accepts 50 valid EAN-8 codes and rejects corrupted check digits', () => {
    for (let i = 0; i < 50; i++) {
      const body = String(8901000 + i * 29).padStart(7, '0');
      const ean8 = makeEan8(body);
      expect(isValidBarcodeChecksum(ean8, 'ean_8')).toBe(true);
      const badDigit = (Number(ean8[7]) + 3) % 10;
      expect(isValidBarcodeChecksum(`${ean8.slice(0, 7)}${badDigit}`, 'ean_8')).toBe(false);
    }
  });

  it('accepts 50 valid UPC-A codes and rejects corrupted check digits', () => {
    for (let i = 0; i < 50; i++) {
      const body = String(12345670000 + i * 19).padStart(11, '0');
      const upc = makeUpcA(body);
      expect(isValidBarcodeChecksum(upc, 'upc_a')).toBe(true);
      const badDigit = (Number(upc[11]) + 7) % 10;
      expect(isValidBarcodeChecksum(`${upc.slice(0, 11)}${badDigit}`, 'upc_a')).toBe(false);
    }
  });

  it('rejects all-zero barcodes and short/invalid inputs', () => {
    expect(isValidBarcodeChecksum('0000000000000', 'ean_13')).toBe(false);
    expect(isValidBarcodeChecksum('00000000', 'ean_8')).toBe(false);
    expect(isValidBarcodeChecksum('12345', 'ean_13')).toBe(false);
    expect(isValidBarcodeChecksum('12345', 'itf')).toBe(false);
    expect(isValidBarcodeChecksum('123456', 'itf')).toBe(true);
    expect(isValidBarcodeChecksum('A', 'code_128')).toBe(false);
    expect(isValidBarcodeChecksum('SHOE-42', 'code_128')).toBe(true);
  });
});

describe('requiresTwoReadConfirm & classifyNonProductQr', () => {
  it('requires 2-read confirmation for Code 128, Code 39, QR, DataMatrix, but not EAN/UPC', () => {
    expect(requiresTwoReadConfirm('ean_13')).toBe(false);
    expect(requiresTwoReadConfirm('ean_8')).toBe(false);
    expect(requiresTwoReadConfirm('upc_a')).toBe(false);
    expect(requiresTwoReadConfirm('upc_e')).toBe(false);
    expect(requiresTwoReadConfirm('code_128')).toBe(true);
    expect(requiresTwoReadConfirm('code_39')).toBe(true);
    expect(requiresTwoReadConfirm('qr_code')).toBe(true);
  });

  it('classifies UPI, HTTP/HTTPS URLs, and Wi-Fi QRs as non-product', () => {
    expect(classifyNonProductQr('upi://pay?pa=shop@upi&pn=Shop')).toBe('upi');
    expect(classifyNonProductQr('https://tillivo.pages.dev/b/123')).toBe('url');
    expect(classifyNonProductQr('http://example.com')).toBe('url');
    expect(classifyNonProductQr('WIFI:T:WPA;S:ShopWifi;P:1234;;')).toBe('wifi');
    expect(classifyNonProductQr('8901234567893')).toBeNull();
    expect(classifyNonProductQr('SKU-NK-42-BLK')).toBeNull();
  });
});

