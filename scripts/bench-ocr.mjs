/* global document */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseLabel } from '../packages/shared/dist/index.js';

const webRequire = createRequire(path.resolve(process.cwd(), 'apps/web/package.json'));
const { chromium } = webRequire('@playwright/test');
const { createWorker } = webRequire('tesseract.js');

const args = process.argv.slice(2);
const limitArg = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : 60;
const assertFloors = args.includes('--assert-floors');

const SYNTH_DIR = path.resolve(process.cwd(), 'fixtures/labels-synth');
const REAL_DIR = path.resolve(process.cwd(), 'fixtures/labels-real');

const BRANDS = [
  'Bata',
  'Relaxo',
  'Sparx',
  'Campus',
  'Paragon',
  'Flite',
  'Woodland',
  'Nike',
  'Adidas',
  'Puma',
];
const COLORS = ['Black', 'White', 'Brown', 'Navy', 'Grey', 'Blue', 'Red', 'Tan'];
const SIZES = ['UK 7', 'UK 8', 'UK 9', 'UK 10', 'EUR 42', 'US 9'];
const MRPS = [499, 599, 799, 999, 1299, 1499, 1999, 2499];
const BARCODES = ['8901234567890', '4006381333931', '036000291452', '96385074'];
const MODELS = ['Runner', 'Walker', 'Classic', 'Comfort', 'Pro', 'Active'];

async function generateSyntheticFixtures(count = 60) {
  fs.mkdirSync(SYNTH_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 900, height: 500 } });

  const gt = [];
  for (let i = 0; i < count; i++) {
    const brand = BRANDS[i % BRANDS.length];
    const model = MODELS[i % MODELS.length];
    const color = COLORS[i % COLORS.length];
    const size = SIZES[i % SIZES.length];
    const mrp = MRPS[i % MRPS.length];
    const barcode = BARCODES[i % BARCODES.length];
    const dark = i % 7 === 0;
    const rotDeg = ((i % 7) - 3) * 1.8; // -5.4..+5.4 deg
    const blurPx = i % 9 === 0 ? 0.6 : 0;

    const dataUrl = await page.evaluate(
      ({ brand, model, color, size, mrp, barcode, dark, rotDeg, blurPx }) => {
        const canvas = document.createElement('canvas');
        canvas.width = 800;
        canvas.height = 440;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = dark ? '#1f2937' : '#f9fafb';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.save();
        ctx.translate(400, 220);
        ctx.rotate((rotDeg * Math.PI) / 180);
        ctx.translate(-400, -220);
        if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;

        ctx.fillStyle = dark ? '#f9fafb' : '#111827';
        ctx.font = 'bold 40px sans-serif';
        ctx.fillText(brand.toUpperCase(), 60, 80);

        ctx.font = '28px sans-serif';
        ctx.fillText(`Model: ${model} Sports`, 60, 140);
        ctx.fillText(`Size: ${size}`, 60, 195);
        ctx.fillText(`Colour: ${color}`, 60, 250);
        ctx.font = 'bold 32px sans-serif';
        ctx.fillText(`M.R.P. Rs. ${mrp}.00`, 60, 315);
        ctx.font = '30px sans-serif';
        ctx.fillText(barcode, 60, 375);
        ctx.restore();
        return canvas.toDataURL('image/png');
      },
      { brand, model, color, size, mrp, barcode, dark, rotDeg, blurPx },
    );

    const file = `label_${String(i + 1).padStart(2, '0')}.png`;
    const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    fs.writeFileSync(path.join(SYNTH_DIR, file), Buffer.from(base64, 'base64'));
    gt.push({
      file,
      expected: {
        brand,
        name: `${brand} ${model}`,
        color: color.toLowerCase(),
        size: size.replace('EUR ', 'EU '),
        mrpPaise: mrp * 100,
        barcode,
      },
    });
  }

  await browser.close();
  fs.writeFileSync(path.join(SYNTH_DIR, 'ground-truth.json'), JSON.stringify(gt, null, 2));
  return gt;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function main() {
  const realGtPath = path.join(REAL_DIR, 'ground-truth.json');
  const usingReal = fs.existsSync(realGtPath);
  const fixtures = usingReal
    ? JSON.parse(fs.readFileSync(realGtPath, 'utf8'))
    : await generateSyntheticFixtures(Math.max(60, limitArg));

  const dir = usingReal ? REAL_DIR : SYNTH_DIR;
  const subset = fixtures.slice(0, limitArg);

  const worker = await createWorker('eng', 1, {
    langPath: path.resolve(process.cwd(), 'apps/web/public/ocr/lang'),
    cacheMethod: 'none',
  });

  const hits = { brand: 0, name: 0, color: 0, size: 0, mrpPaise: 0, barcode: 0 };
  const latencies = [];
  let peakRssBytes = process.memoryUsage().rss;

  for (const item of subset) {
    const imgBuf = fs.readFileSync(path.join(dir, item.file));
    const t0 = performance.now();
    const { data } = await worker.recognize(imgBuf);
    const dt = performance.now() - t0;
    latencies.push(dt);
    peakRssBytes = Math.max(peakRssBytes, process.memoryUsage().rss);

    const lines = (data.lines ?? []).map((l) => ({
      text: l.text,
      confidence: l.confidence,
      bbox: l.bbox,
      words: (l.words ?? []).map((w) => ({ text: w.text, confidence: w.confidence, bbox: w.bbox })),
    }));
    // Fallback if lines array is empty
    const parsedLines =
      lines.length > 0
        ? lines
        : data.text.split('\n').map((t, idx) => ({
            text: t,
            confidence: data.confidence ?? 80,
            bbox: { x0: 0, y0: idx * 30, x1: 400, y1: idx * 30 + 24 },
            words: [],
          }));

    const res = parseLabel(
      { text: data.text, meanConfidence: data.confidence, lines: parsedLines },
      { businessType: 'shoe' },
    );

    if (String(res.filled.brand?.value ?? '').toLowerCase() === item.expected.brand.toLowerCase())
      hits.brand++;
    if (
      String(res.filled.name?.value ?? '')
        .toLowerCase()
        .includes(item.expected.brand.toLowerCase())
    )
      hits.name++;
    if (String(res.filled.color?.value ?? '').toLowerCase() === item.expected.color.toLowerCase())
      hits.color++;
    if (String(res.filled.size?.value ?? '') === item.expected.size) hits.size++;
    if (Number(res.filled.mrpPaise?.value ?? 0) === item.expected.mrpPaise) hits.mrpPaise++;
    if (String(res.filled.barcode?.value ?? '') === item.expected.barcode) hits.barcode++;
  }

  await worker.terminate();
  latencies.sort((a, b) => a - b);

  const n = subset.length;
  const pct = (k) => Math.round((hits[k] / n) * 100);
  const report = {
    engine: 'tesseract.js@7.0.0 (eng.traineddata.gz)',
    fixtureSource: usingReal ? 'REAL' : 'SYNTHETIC_ONLY',
    count: n,
    accuracyPct: {
      brand: pct('brand'),
      name: pct('name'),
      color: pct('color'),
      size: pct('size'),
      mrpPaise: pct('mrpPaise'),
      barcode: pct('barcode'),
    },
    latencyMs: {
      p50: Math.round(percentile(latencies, 50)),
      p95: Math.round(percentile(latencies, 95)),
    },
    peakRssMb: Math.round(peakRssBytes / (1024 * 1024)),
    assetDownloadMb: 6.3, // worker (0.11 MB) + simd wasm (3.3 MB) + eng.traineddata.gz (2.9 MB)
  };

  console.log(JSON.stringify(report, null, 2));

  if (assertFloors) {
    if (
      report.accuracyPct.brand < 85 ||
      report.accuracyPct.size < 85 ||
      report.accuracyPct.mrpPaise < 85 ||
      report.accuracyPct.barcode < 85
    ) {
      throw new Error(`OCR accuracy below floor: ${JSON.stringify(report.accuracyPct)}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
