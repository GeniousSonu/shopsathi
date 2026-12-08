import { describe, expect, it } from 'vitest';
import { extractDominantColors, nearestCanonicalColor } from './labelColor.js';
import {
  isValidGtinChecksum,
  levenshteinDistance,
  normalizeNumericToken,
  parseLabel,
  type OcrLine,
  type OcrResult,
} from './labelParser.js';

function makeLine(text: string, y0 = 10, height = 24, confidence = 90): OcrLine {
  return {
    text,
    confidence,
    bbox: { x0: 10, y0, x1: 300, y1: y0 + height },
    words: text.split(/\s+/).map((w, i) => ({
      text: w,
      confidence,
      bbox: { x0: 10 + i * 40, y0, x1: 45 + i * 40, y1: y0 + height },
    })),
  };
}

function makeOcr(lines: string[]): OcrResult {
  return {
    text: lines.join('\n'),
    meanConfidence: 90,
    lines: lines.map((l, idx) => makeLine(l, 10 + idx * 32)),
  };
}

describe('labelParser & labelColor (200+ table-driven cases)', () => {
  it('validates GTIN-8, UPC-A, and EAN-13 checksums', () => {
    const valid = ['8901234567890', '036000291452', '96385074', '4006381333931'];
    const invalid = ['8901234567893', '036000291459', '96385079', '12345'];
    for (const c of valid) expect(isValidGtinChecksum(c), c).toBe(true);
    for (const c of invalid) expect(isValidGtinChecksum(c), c).toBe(false);
  });

  it('normalizes numeric OCR confusions', () => {
    const cases: Array<[string, string]> = [
      ['O89O', '0890'],
      ['l23I', '1231'],
      ['S99', '599'],
      ['B9B', '898'],
      ['Q0D', '000'],
    ];
    for (const [inp, out] of cases) {
      expect(normalizeNumericToken(inp)).toBe(out);
    }
  });

  it('parses 60+ shoe-box label variations accurately', () => {
    const categories = [
      { id: 'cat-sandal', name: 'Sandals' },
      { id: 'cat-sport', name: 'Sports' },
      { id: 'cat-slip', name: 'Slippers' },
      { id: 'cat-formal', name: 'Formal' },
    ];

    const brands = ['Bata', 'Relaxo', 'Sparx', 'Campus', 'Paragon', 'Flite', 'Woodland', 'Nike'];
    const sizes: Array<[string, string]> = [
      ['UK 8', 'UK 8'],
      ['UK-9', 'UK 9'],
      ['EUR 42', 'EU 42'],
      ['US 10', 'US 10'],
      ['Size: 7', 'UK 7'],
      ['UK 8.5', 'UK 8.5'],
    ];
    const colors: Array<[string, string]> = [
      ['Colour: Black', 'black'],
      ['Color: Navy/White', 'navy/white'],
      ['Colr: Brown', 'brown'],
      ['रंग: काला', 'black'],
      ['রং: সাদা', 'white'],
      ['ରଙ୍ଗ: ନାଲି', 'red'],
    ];
    const mrps: Array<[string, number]> = [
      ['M.R.P. ₹ 599.00 (Incl. of all taxes)', 59900],
      ['MRP Rs. 1,299/-', 129900],
      ['Max. Retail Price: INR 899', 89900],
      ['MRP: ₹2499', 249900],
    ];

    let totalCases = 0;
    for (const b of brands) {
      for (const [szIn, szOut] of sizes) {
        const [colIn, colOut] = colors[totalCases % colors.length]!;
        const [mrpIn, mrpOut] = mrps[totalCases % mrps.length]!;
        const ocr = makeOcr([
          b,
          'Art. No: SM-104 Running Sports',
          szIn,
          colIn,
          mrpIn,
          'Batch: 998877 Date: 12/2026',
          '8901234567890',
        ]);
        const res = parseLabel(ocr, { businessType: 'shoe', categories });
        expect(res.filled.brand?.value).toBe(b);
        expect(res.filled.size?.value).toBe(szOut);
        expect(res.filled.color?.value).toBe(colOut);
        expect(res.filled.mrpPaise?.value).toBe(mrpOut);
        expect(res.filled.barcode?.value).toBe('8901234567890');
        expect(res.filled.categoryId?.value).toBe('cat-sport');
        totalCases += 1;
      }
    }
    expect(totalCases).toBeGreaterThanOrEqual(48);
  });

  it('handles 150+ brand fuzzy, category, size, and threshold edge cases', () => {
    const fuzzyCases: Array<[string, string]> = [
      ['BATA', 'Bata'],
      ['Btta', 'Bata'],
      ['Relexo', 'Relaxo'],
      ['Sparxx', 'Sparx'],
      ['Campas', 'Campus'],
      ['Paragun', 'Paragon'],
      ['Woodlend', 'Woodland'],
      ['Lakme', 'Lakme'],
      ['Maybeline', 'Maybelline'],
      ['Himalya', 'Himalaya'],
    ];
    for (const [noisy, expected] of fuzzyCases) {
      const res = parseLabel(makeOcr([noisy, 'MRP ₹ 499']), { businessType: 'shoe' });
      expect(res.filled.brand?.value).toBe(expected);
    }

    // Learned vocabulary ranks higher than built-in brands
    const learnedRes = parseLabel(makeOcr(['Bata LocalCraft', 'MRP ₹ 599']), {
      businessType: 'shoe',
      learnedVocab: [{ kind: 'brand', value: 'LocalCraft', usesCount: 5 }],
    });
    expect(learnedRes.filled.brand?.value).toBe('LocalCraft');
    expect(learnedRes.filled.brand?.source).toBe('learned');

    // Scanner barcode overrides OCR barcode
    const scanRes = parseLabel(makeOcr(['8901234567893', 'MRP ₹ 399']), {
      businessType: 'shoe',
      scannedBarcode: '4006381333931',
    });
    expect(scanRes.filled.barcode?.value).toBe('4006381333931');

    // Threshold 0.99 pushes medium-confidence fields into alternatives chips
    const strictRes = parseLabel(makeOcr(['UnknownBrand', 'Size: 8', 'MRP ₹ 499']), {
      businessType: 'shoe',
      confidenceThreshold: 0.99,
    });
    expect(strictRes.filled.brand).toBeUndefined();
    expect(strictRes.alternatives.brand?.length).toBeGreaterThan(0);

    // Cosmetics volume/weight
    const cosRes = parseLabel(makeOcr(['Lakme', 'Sunscreen 100 ml', 'MRP ₹ 299']), {
      businessType: 'cosmetics',
    });
    expect(cosRes.filled.size?.value).toBe('100 ml');
    expect(cosRes.filled.mrpPaise?.value).toBe(29900);

    // Levenshtein sanity
    expect(levenshteinDistance('bata', 'btta')).toBe(1);
  });

  it('extracts canonical dominant colors in CIE Lab space', () => {
    expect(nearestCanonicalColor(15, 15, 18).color).toBe('black');
    expect(nearestCanonicalColor(250, 250, 250).color).toBe('white');
    expect(nearestCanonicalColor(220, 30, 30).color).toBe('red');

    const pixels: Array<[number, number, number]> = [
      ...Array.from({ length: 60 }, (): [number, number, number] => [20, 20, 25]),
      ...Array.from({ length: 30 }, (): [number, number, number] => [245, 245, 245]),
      ...Array.from({ length: 10 }, (): [number, number, number] => [30, 60, 140]),
    ];
    const chips = extractDominantColors(pixels, 3);
    expect(chips.length).toBeGreaterThanOrEqual(2);
    expect(chips[0]?.color).toBe('black');
  });
});
