import dictionaries from './data/labelDictionaries.json' with { type: 'json' };

export interface DominantColorChip {
  color: string;
  hex: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

// Convert sRGB [0..255] to approximate CIE Lab for perceptual distance
function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const rl = lin(r);
  const gl = lin(g);
  const bl = lin(b);
  const x = (rl * 0.4124 + gl * 0.3576 + bl * 0.1805) / 0.95047;
  const y = (rl * 0.2126 + gl * 0.7152 + bl * 0.0722) / 1.0;
  const z = (rl * 0.0193 + gl * 0.1192 + bl * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function labDistSq(a: [number, number, number], b: [number, number, number]): number {
  const dl = a[0] - b[0];
  const da = a[1] - b[1];
  const db = a[2] - b[2];
  return dl * dl + da * da + db * db;
}

const CANONICAL_LAB = Object.entries(dictionaries.colors)
  .filter(([name]) => name !== 'multi')
  .map(([name, info]) => {
    const [r, g, b] = hexToRgb(info.hex);
    return { name, hex: info.hex, lab: rgbToLab(r, g, b) };
  });

export function nearestCanonicalColor(r: number, g: number, b: number): DominantColorChip {
  const target = rgbToLab(r, g, b);
  let best = CANONICAL_LAB[0]!;
  let bestDist = Infinity;
  for (const c of CANONICAL_LAB) {
    const d = labDistSq(target, c.lab);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return { color: best.name, hex: best.hex };
}

/**
 * Extracts up to 3 dominant canonical colors from an array of [r, g, b] pixels
 * using deterministic k-means clustering and Lab nearest-color matching.
 */
export function extractDominantColors(
  pixels: ReadonlyArray<readonly [number, number, number]>,
  k = 3,
): DominantColorChip[] {
  if (pixels.length === 0) return [];
  const sampleStep = Math.max(1, Math.floor(pixels.length / 400));
  const samples: Array<readonly [number, number, number]> = [];
  for (let i = 0; i < pixels.length; i += sampleStep) {
    samples.push(pixels[i]!);
  }

  const numClusters = Math.min(k, samples.length);
  const centroids: Array<[number, number, number]> = [];
  for (let i = 0; i < numClusters; i++) {
    const p = samples[Math.floor((i * samples.length) / numClusters)]!;
    centroids.push([p[0], p[1], p[2]]);
  }

  const counts = new Array<number>(numClusters).fill(0);
  for (let iter = 0; iter < 6; iter++) {
    const sums = Array.from({ length: numClusters }, () => [0, 0, 0]);
    counts.fill(0);
    for (const p of samples) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let c = 0; c < numClusters; c++) {
        const cen = centroids[c]!;
        const d = (p[0] - cen[0]) ** 2 + (p[1] - cen[1]) ** 2 + (p[2] - cen[2]) ** 2;
        if (d < bestDist) {
          bestDist = d;
          bestIdx = c;
        }
      }
      counts[bestIdx]! += 1;
      sums[bestIdx]![0]! += p[0];
      sums[bestIdx]![1]! += p[1];
      sums[bestIdx]![2]! += p[2];
    }
    for (let c = 0; c < numClusters; c++) {
      if (counts[c]! > 0) {
        centroids[c] = [
          sums[c]![0]! / counts[c]!,
          sums[c]![1]! / counts[c]!,
          sums[c]![2]! / counts[c]!,
        ];
      }
    }
  }

  const ordered = centroids
    .map((rgb, idx) => ({ rgb, count: counts[idx]! }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count);

  const seen = new Set<string>();
  const chips: DominantColorChip[] = [];
  for (const item of ordered) {
    const chip = nearestCanonicalColor(item.rgb[0], item.rgb[1], item.rgb[2]);
    if (!seen.has(chip.color)) {
      seen.add(chip.color);
      chips.push(chip);
    }
    if (chips.length >= 3) break;
  }
  return chips;
}
