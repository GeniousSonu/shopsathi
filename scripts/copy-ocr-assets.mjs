import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outDir = path.resolve(root, 'apps/web/public/ocr');
const langDir = path.join(outDir, 'lang');
fs.mkdirSync(langDir, { recursive: true });

const copies = [
  ['apps/web/node_modules/tesseract.js/dist/worker.min.js', path.join(outDir, 'worker.min.js')],
  [
    'apps/web/node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
    path.join(langDir, 'eng.traineddata.gz'),
  ],
];

const corePkgDir = path.dirname(
  path.resolve(
    root,
    'node_modules/.pnpm/tesseract.js-core@7.0.0/node_modules/tesseract.js-core/package.json',
  ),
);
for (const f of fs.readdirSync(corePkgDir)) {
  if (/^tesseract-core.*\.wasm(\.js)?$/.test(f)) {
    copies.push([path.join(corePkgDir, f), path.join(outDir, f)]);
  }
}

for (const [srcRel, dest] of copies) {
  const src = path.isAbsolute(srcRel) ? srcRel : path.resolve(root, srcRel);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
  }
}

console.log('Copied self-hosted Tesseract.js OCR assets to apps/web/public/ocr/');

// Copy self-hosted zxing-wasm reader binary for barcode-detector (MIT/Apache-2.0, zero CDN)
const scanDir = path.resolve(root, 'apps/web/public/scan');
fs.mkdirSync(scanDir, { recursive: true });
const zxingPkgDir = path.dirname(
  path.resolve(
    root,
    'node_modules/.pnpm/zxing-wasm@3.1.8_@types+emscripten@1.41.6/node_modules/zxing-wasm/package.json',
  ),
);
const zxingWasmSrc = path.join(zxingPkgDir, 'dist/reader/zxing_reader.wasm');
if (fs.existsSync(zxingWasmSrc)) {
  fs.copyFileSync(zxingWasmSrc, path.join(scanDir, 'zxing_reader.wasm'));
  console.log('Copied self-hosted zxing_reader.wasm to apps/web/public/scan/');
}
