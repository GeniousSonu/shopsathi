import { formatReceiptTextLines, type ReceiptModel } from '@shopsathi/shared';

export interface PrinterTransport {
  sendChunks(chunks: Uint8Array[]): Promise<void>;
}

const ESC = 0x1b;
const GS = 0x1d;

export function encodeEscPosTextReceipt(model: ReceiptModel): Uint8Array {
  const encoder = new TextEncoder();
  const lines = formatReceiptTextLines(model);
  const parts: Uint8Array[] = [
    new Uint8Array([ESC, 0x40]), // Initialize printer
    new Uint8Array([ESC, 0x61, 0x01]), // Center align
    encoder.encode(`${lines[0] ?? ''}\n`),
    new Uint8Array([ESC, 0x61, 0x00]), // Left align
    ...lines.slice(1).map((line) => encoder.encode(`${line}\n`)),
    new Uint8Array([0x0a, 0x0a, 0x0a]),
    new Uint8Array([GS, 0x56, 0x00]), // Full cut
  ];

  const totalLen = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/**
 * Encodes a 1-bit monochrome bitmap into ESC/POS GS v 0 raster command.
 * Used for Bengali, Odia, and Hindi receipts when printer lacks Indic fonts (PRD 8.8).
 */
export function encodeRasterBitmapCommand(
  widthPx: number,
  heightPx: number,
  packedBytes: Uint8Array,
): Uint8Array {
  const widthBytes = Math.ceil(widthPx / 8);
  const xL = widthBytes & 0xff;
  const xH = (widthBytes >> 8) & 0xff;
  const yL = heightPx & 0xff;
  const yH = (heightPx >> 8) & 0xff;

  const header = new Uint8Array([ESC, 0x40, GS, 0x76, 0x30, 0x00, xL, xH, yL, yH]);
  const footer = new Uint8Array([0x0a, 0x0a, 0x0a, GS, 0x56, 0x00]);

  const out = new Uint8Array(header.length + packedBytes.length + footer.length);
  out.set(header, 0);
  out.set(packedBytes, header.length);
  out.set(footer, header.length + packedBytes.length);
  return out;
}

export function renderReceiptToEscPosBitmap(
  model: ReceiptModel,
  paperWidth: 58 | 80 = 58,
): Uint8Array {
  const widthPx = paperWidth === 80 ? 576 : 384;
  const lines = formatReceiptTextLines(model);
  const lineHeight = 24;
  const heightPx = Math.max(64, lines.length * lineHeight + 24);

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return encodeEscPosTextReceipt(model);
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthPx, heightPx);
  ctx.fillStyle = '#000000';
  ctx.font = '18px sans-serif';
  lines.forEach((line, idx) => {
    ctx.fillText(line, 4, (idx + 1) * lineHeight);
  });

  const imgData = ctx.getImageData(0, 0, widthPx, heightPx).data;
  const widthBytes = Math.ceil(widthPx / 8);
  const packed = new Uint8Array(widthBytes * heightPx);

  for (let y = 0; y < heightPx; y++) {
    for (let x = 0; x < widthPx; x++) {
      const idx = (y * widthPx + x) * 4;
      const r = imgData[idx] ?? 255;
      const g = imgData[idx + 1] ?? 255;
      const b = imgData[idx + 2] ?? 255;
      const lum = (r + g + b) / 3;
      if (lum < 128) {
        const byteIdx = y * widthBytes + (x >> 3);
        packed[byteIdx] = (packed[byteIdx] ?? 0) | (0x80 >> (x & 7));
      }
    }
  }

  return encodeRasterBitmapCommand(widthPx, heightPx, packed);
}

export function chunkBytes(data: Uint8Array, chunkSize = 100): Uint8Array[] {
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < data.length; i += chunkSize) {
    chunks.push(data.slice(i, i + chunkSize));
  }
  return chunks;
}

export async function printReceipt(
  model: ReceiptModel,
  options: { paperWidth?: 58 | 80; transport?: PrinterTransport } = {},
): Promise<'bluetooth' | 'pdf_fallback'> {
  const useBitmap = model.language === 'bn' || model.language === 'or' || model.language === 'hi';
  const payload = useBitmap
    ? renderReceiptToEscPosBitmap(model, options.paperWidth ?? 58)
    : encodeEscPosTextReceipt(model);

  if (options.transport) {
    await options.transport.sendChunks(chunkBytes(payload, 100));
    return 'bluetooth';
  }

  // Web Bluetooth printing when available in Chrome Android
  const nav = navigator as Navigator & {
    bluetooth?: {
      requestDevice: (opts: unknown) => Promise<{
        gatt?: {
          connect: () => Promise<{
            getPrimaryServices: () => Promise<
              Array<{
                getCharacteristics: () => Promise<
                  Array<{
                    properties: { write?: boolean; writeWithoutResponse?: boolean };
                    writeValue: (d: BufferSource) => Promise<void>;
                  }>
                >;
              }>
            >;
          }>;
        };
      }>;
    };
  };

  if (nav.bluetooth) {
    try {
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb'],
      });
      const server = await device.gatt?.connect();
      const services = await server?.getPrimaryServices();
      const chars = services?.[0] ? await services[0].getCharacteristics() : [];
      const writable = chars.find((c) => c.properties.write || c.properties.writeWithoutResponse);
      if (writable) {
        for (const chunk of chunkBytes(payload, 100)) {
          await writable.writeValue(chunk as unknown as BufferSource);
        }
        return 'bluetooth';
      }
    } catch {
      // Fall back to PDF/browser print below
    }
  }

  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print();
  }
  return 'pdf_fallback';
}
