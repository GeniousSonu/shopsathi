import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { ProductSearchEngine } from '../packages/shared/dist/index.js';

const BRANDS = ['Bata', 'Campus', 'Sparx', 'Paragon', 'Relaxo', 'Woodland', 'Nike', 'Adidas'];
const COLORS = ['Black', 'White', 'Brown', 'Blue', 'Red', 'Tan', 'Grey'];
const SIZES = ['6', '7', '8', '9', '10', '11'];
const CATS = ['Sports', 'Sandals', 'Formal', 'Slippers', 'Kids'];

function generateDocs(count) {
  const docs = new Array(count);
  for (let i = 0; i < count; i++) {
    const brand = BRANDS[i % BRANDS.length];
    const color = COLORS[i % COLORS.length];
    const size = SIZES[i % SIZES.length];
    const cat = CATS[i % CATS.length];
    docs[i] = {
      id: `v-${i}`,
      productId: `p-${Math.floor(i / 4)}`,
      businessId: 'biz-bench',
      productName: `${brand} Comfort ${cat} ${i}`,
      brand,
      modelNo: `ART-${1000 + (i % 500)}`,
      categoryId: `cat-${i % CATS.length}`,
      categoryName: cat,
      sku: `${brand.toUpperCase()}-${i}`,
      barcode: String(8901000000000 + i),
      barcodeNorm: String(8901000000000 + i),
      size,
      color,
      pricePaise: 99900 + (i % 10) * 10000,
      mrpPaise: 129900 + (i % 10) * 10000,
      minPricePaise: 85000,
      onHand: i % 7 === 0 ? 0 : 12,
      active: true,
      salesCount: i % 30,
    };
  }
  return docs;
}

function percentile(sorted, p) {
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx] ?? 0;
}

function runBench(count) {
  const docs = generateDocs(count);
  const engine = new ProductSearchEngine();

  const memBefore = process.memoryUsage().heapUsed;
  const tBuild0 = performance.now();
  engine.replaceAll(docs);
  const buildMs = performance.now() - tBuild0;
  const memAfter = process.memoryUsage().heapUsed;
  const memMb = Math.max(0, (memAfter - memBefore) / (1024 * 1024));

  const queries = [
    'black 8 bata',
    'काला campus',
    '8901000001234',
    'ART-1042',
    'woodland',
    'sandal 9',
    'compfort',
    'BATA-42',
  ];

  const latencies = [];
  for (let round = 0; round < 5; round++) {
    for (const q of queries) {
      const t0 = performance.now();
      engine.search(q, { limit: 30 });
      latencies.push(performance.now() - t0);
    }
  }
  latencies.sort((a, b) => a - b);

  return {
    count,
    buildMs: Number(buildMs.toFixed(1)),
    p50Ms: Number(percentile(latencies, 50).toFixed(2)),
    p95Ms: Number(percentile(latencies, 95).toFixed(2)),
    memMb: Number(memMb.toFixed(1)),
  };
}

const r5k = runBench(5000);
const r50k = runBench(50000);

const lines = [
  '# Product Search Benchmark (`pnpm bench:search`)',
  '',
  '- **Library:** `minisearch` (MIT) + `Intl.Segmenter` Unicode tokenization + 4-lang colour aliases',
  '',
  '| Variants | Index Build (ms) | Query p50 (ms) | Query p95 (ms) | Est. Heap Delta (MB) |',
  '| ---: | ---: | ---: | ---: | ---: |',
  `| ${r5k.count.toLocaleString()} | ${r5k.buildMs} | ${r5k.p50Ms} | ${r5k.p95Ms} | ${r5k.memMb} |`,
  `| ${r50k.count.toLocaleString()} | ${r50k.buildMs} | ${r50k.p50Ms} | ${r50k.p95Ms} | ${r50k.memMb} |`,
  '',
];

const outPath = path.resolve(process.cwd(), 'docs/QA/SEARCH_BENCH.md');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, lines.join('\n'));
console.log(lines.join('\n'));

