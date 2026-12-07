import { describe, expect, it } from 'vitest';
import { buildWhatsAppBillText, formatReceiptTextLines, type ReceiptModel } from './receipt.js';
import { SUPPORTED_LANGUAGES } from './schemas.js';

const baseModel: ReceiptModel = {
  businessName: 'Station Shoes',
  businessAddress: 'Platform Road',
  businessPhone: '+919876543210',
  gstin: null,
  billNo: 'SHO-D1-000001',
  createdAtIso: '2026-12-07T10:00:00.000Z',
  items: [{ name: 'Bata Sandal', size: '7', qty: 1, mrpPaise: 70000, lineTotalPaise: 60000 }],
  subtotalPaise: 60000,
  discountPaise: 0,
  coinDiscountPaise: 0,
  coinsRedeemed: 0,
  coinsEarned: 10,
  totalPaise: 60000,
  paymentSummary: 'Cash: ₹600',
  footer: 'Visit again',
  publicUrl: 'https://shopsathi.pages.dev/b/abc123',
  language: 'en',
};

describe('receipt & WhatsApp formatting', () => {
  it('formats receipt lines and WhatsApp summary in all 4 languages', () => {
    for (const lang of SUPPORTED_LANGUAGES) {
      const model = { ...baseModel, language: lang };
      const lines = formatReceiptTextLines(model);
      expect(lines.some((l) => l.includes('SHO-D1-000001'))).toBe(true);

      const wa = buildWhatsAppBillText(model);
      expect(wa).toContain('Station Shoes');
      expect(wa).toContain('https://shopsathi.pages.dev/b/abc123');
    }
  });
});

