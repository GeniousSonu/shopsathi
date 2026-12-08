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
