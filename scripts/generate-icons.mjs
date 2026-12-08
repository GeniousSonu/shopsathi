import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve(process.cwd(), 'apps/web/public/icons');
fs.mkdirSync(outDir, { recursive: true });

function writeSvg(filename, size, maskable = false) {
  const rx = maskable ? 0 : Math.round(size * 0.16);
  const pad = maskable ? Math.round(size * 0.24) : Math.round(size * 0.22);
  const barH = Math.round(size * 0.11);
  const stemW = Math.round(size * 0.12);
  const topW = size - pad * 2;
  const stemX = Math.round((size - stemW) / 2);
  const stemH = size - pad * 2 - barH;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <rect width="${size}" height="${size}" rx="${rx}" fill="#0f172a" />
  <rect x="${pad}" y="${pad}" width="${topW}" height="${barH}" rx="4" fill="#ffffff" />
  <rect x="${stemX}" y="${pad + barH - 2}" width="${stemW}" height="${stemH + 2}" rx="4" fill="#ffffff" />
</svg>\n`;
  fs.writeFileSync(path.join(outDir, filename), svg);
}

// Pure-Node minimal PNG encoder (RGBA)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function writePng(filename, size, maskable = false) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const pad = maskable ? Math.round(size * 0.24) : Math.round(size * 0.22);
  const barH = Math.round(size * 0.11);
  const stemW = Math.round(size * 0.12);
  const stemX0 = Math.round((size - stemW) / 2);
  const stemX1 = stemX0 + stemW;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const inTopBar = y >= pad && y < pad + barH && x >= pad && x < size - pad;
      const inStem = y >= pad + barH && y < size - pad && x >= stemX0 && x < stemX1;
      const isWhite = inTopBar || inStem;
      const idx = rowStart + 1 + x * 4;
      raw[idx] = isWhite ? 255 : 15; // R
      raw[idx + 1] = isWhite ? 255 : 23; // G
      raw[idx + 2] = isWhite ? 255 : 42; // B
      raw[idx + 3] = 255; // A
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(path.join(outDir, filename), png);
}

writeSvg('icon-192.svg', 192, false);
writeSvg('icon-512.svg', 512, false);
writePng('icon-192.png', 192, false);
writePng('icon-512.png', 512, false);
writePng('icon-maskable-512.png', 512, true);
console.log('Generated Tillivo icons in apps/web/public/icons');

