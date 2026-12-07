import { describe, expect, it } from 'vitest';
import type { ReceiptModel } from '@shopsathi/shared';
import {
  chunkBytes,
  encodeEscPosTextReceipt,
  encodeRasterBitmapCommand,
  printReceipt,
  type PrinterTransport,
} from './printer';

const sampleModel: ReceiptModel = {
  businessName: 'Station Shoes',
  businessAddress: 'Bazaar Road',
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
  footer: 'Thank you',
  publicUrl: null,
  language: 'en',
};

describe('printer ESC/POS & bitmap encoding', () => {
  it('encodes ESC/POS text receipt with init and cut bytes and chunks for Bluetooth', async () => {
    const bytes = encodeEscPosTextReceipt(sampleModel);
    expect(bytes[0]).toBe(0x1b);
    expect(bytes[1]).toBe(0x40);
    expect(bytes[bytes.length - 3]).toBe(0x1d); // GS V 0 cut
    expect(bytes[bytes.length - 2]).toBe(0x56);

    const sent: Uint8Array[] = [];
    const mockTransport: PrinterTransport = {
      async sendChunks(chunks) {
        sent.push(...chunks);
      },
    };

    const mode = await printReceipt(sampleModel, { transport: mockTransport });
    expect(mode).toBe('bluetooth');
    expect(sent.length).toBeGreaterThan(0);
    expect(chunkBytes(bytes, 50).length).toBeGreaterThan(1);
  });

  it('encodes GS v 0 raster bitmap header for Indic fallback', () => {
    const cmd = encodeRasterBitmapCommand(384, 2, new Uint8Array(48 * 2));
    expect(cmd[2]).toBe(0x1d); // GS
    expect(cmd[3]).toBe(0x76); // v
    expect(cmd[4]).toBe(0x30); // 0
  });
});

