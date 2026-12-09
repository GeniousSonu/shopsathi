import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { barcodeCandidates, computeGs1CheckDigit } from '../packages/shared/dist/index.js';

const bdDir = fs.realpathSync(path.resolve(process.cwd(), 'apps/web/node_modules/barcode-detector'));
const zxingPkgDir = path.resolve(bdDir, '../zxing-wasm');
const { writeBarcode, readBarcodes } = await import(
  path.join(zxingPkgDir, 'dist/es/full/index.js')
);

const ean13 = (body) => `${body}${computeGs1CheckDigit(body)}`;
const ean8 = (body) => `${body}${computeGs1CheckDigit(body)}`;
const upca = (body) => `${body}${computeGs1CheckDigit(body)}`;

const FIXTURES = [
  { format: 'EAN-13', value: ean13('890123456789'), label: 'Indian retail EAN-13' },
  { format: 'EAN-13', value: ean13('890105885123'), label: 'FMCG EAN-13' },
  { format: 'EAN-8', value: ean8('9638507'), label: 'Compact EAN-8' },
  { format: 'UPC-A', value: upca('01234567890'), label: 'UPC-A 12-digit' },
  { format: 'Code128', value: 'SHOE-NK-42-BLK', label: 'Shoe box Code 128' },
  { format: 'Code39', value: 'SKU-4012', label: 'Warehouse Code 39' },
  { format: 'ITF', value: ean13('1890123456789').slice(0, 14), label: 'Carton ITF-14' },
  { format: 'QRCode', value: 'ITEM-NURSERY-ROSE-01', label: 'Nursery tag QR' },
];

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function main() {
  const results = [];
  const allLatencies = [];

  for (const fx of FIXTURES) {
    const written = await writeBarcode(fx.value, {
      format: fx.format,
      scale: 4,
      withHRT: false,
    });
    const imgBlob = written.image;
    const decodeTimes = [];
    let hits = 0;
    const runs = 5;

    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      const decoded = await readBarcodes(imgBlob, {
        tryHarder: true,
      });
      const dt = performance.now() - t0;
      decodeTimes.push(dt);
      allLatencies.push(dt);
      if (decoded.some((d) => barcodeCandidates(d.text).includes(fx.value))) {
        hits++;
      }
    }

    decodeTimes.sort((a, b) => a - b);
    results.push({
      ...fx,
      accuracyPct: Math.round((hits / runs) * 100),
      p50Ms: Number(percentile(decodeTimes, 50).toFixed(2)),
      p95Ms: Number(percentile(decodeTimes, 95).toFixed(2)),
    });
  }

  allLatencies.sort((a, b) => a - b);
  const overallP50 = Number(percentile(allLatencies, 50).toFixed(2));
  const overallP95 = Number(percentile(allLatencies, 95).toFixed(2));
  const totalAccuracy = Math.round(
    results.reduce((s, r) => s + r.accuracyPct, 0) / results.length,
  );

  const lines = [
    '# Barcode Scanner Benchmark (`pnpm bench:scan`)',
    '',
    `- **Engine:** Self-hosted \`barcode-detector\` (\`zxing-wasm/reader\` WASM, MIT/Apache-2.0, 925 KB)`,
    `- **Overall accuracy:** ${totalAccuracy}% (${results.length} symbologies × 5 runs)`,
    `- **Decode latency:** p50 = ${overallP50} ms, p95 = ${overallP95} ms`,
    '',
    '| Symbology | Sample Value | Label | Accuracy | p50 (ms) | p95 (ms) |',
    '| --- | --- | --- | --- | ---: | ---: |',
    ...results.map(
      (r) =>
        `| ${r.format} | \`${r.value}\` | ${r.label} | ${r.accuracyPct}% | ${r.p50Ms} | ${r.p95Ms} |`,
    ),
    '',
  ];

  const outPath = path.resolve(process.cwd(), 'docs/QA/SCAN_BENCH.md');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, lines.join('\n'));
  console.log(lines.join('\n'));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
