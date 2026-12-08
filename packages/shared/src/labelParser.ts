import brands from './data/brands.json' with { type: 'json' };
import dictionaries from './data/labelDictionaries.json' with { type: 'json' };
import type { BusinessType } from './categories.js';

export interface OcrBBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrWord {
  text: string;
  confidence: number; // 0..100
  bbox: OcrBBox;
}

export interface OcrLine {
  text: string;
  confidence: number; // 0..100
  bbox: OcrBBox;
  words: OcrWord[];
}

export interface OcrResult {
  text: string;
  meanConfidence: number; // 0..100
  lines: OcrLine[];
  durationMs?: number;
}

export interface OcrEngine {
  readonly name: string;
  recognize(
    input: ImageBitmap | Uint8Array | Buffer,
    options?: { languages?: string[]; psm?: number },
  ): Promise<OcrResult>;
}

export type LabelFieldName =
  | 'brand'
  | 'name'
  | 'article'
  | 'color'
  | 'size'
  | 'mrpPaise'
  | 'barcode'
  | 'categoryId'
  | 'segment';

export type SuggestionSource = 'label' | 'dictionary' | 'learned' | 'pixels';

export interface LabelSuggestion {
  field: LabelFieldName;
  value: string | number;
  confidence: number; // 0..1
  source: SuggestionSource;
  evidence: string;
  display?: string;
  hex?: string;
}

export interface LearnedVocabEntry {
  kind: 'brand' | 'colour_alias' | 'category_alias' | 'name_alias';
  value: string;
  usesCount: number;
}

export interface ParseLabelOptions {
  businessType: BusinessType;
  categories?: Array<{ id: string; name: string }>;
  learnedVocab?: LearnedVocabEntry[];
  scannedBarcode?: string;
  confidenceThreshold?: number;
}

export interface ParsedLabelResult {
  filled: Partial<Record<LabelFieldName, LabelSuggestion>>;
  alternatives: Partial<Record<LabelFieldName, LabelSuggestion[]>>;
  allSuggestions: LabelSuggestion[];
}

export const DEFAULT_LABEL_CONFIDENCE_THRESHOLD = 0.7;

export function normalizeNumericToken(token: string): string {
  return token
    .replace(/[OoQD]/g, '0')
    .replace(/[lI|]/g, '1')
    .replace(/[Ss]/g, '5')
    .replace(/[Bb]/g, '8');
}

export function isValidGtinChecksum(digits: string): boolean {
  if (!/^\d{8}$|^\d{12}$|^\d{13}$/.test(digits)) return false;
  const arr = digits.split('').map(Number);
  const check = arr[arr.length - 1]!;
  let sum = 0;
  for (let i = arr.length - 2, pos = 0; i >= 0; i--, pos++) {
    sum += arr[i]! * (pos % 2 === 0 ? 3 : 1);
  }
  const expected = (10 - (sum % 10)) % 10;
  return check === expected;
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j]!;
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j]!, dp[j - 1]!);
      prev = tmp;
    }
  }
  return dp[n]!;
}

function normalizeLabelText(raw: string): string {
  return raw
    .replace(/[₹]/g, ' ₹ ')
    .replace(/\b(M\.?\s*R\.?\s*P\.?|MAX\.?\s*RETAIL\s*PRICE)\b/gi, ' MRP ')
    .replace(/\b(Rs|INR)\.?/gi, ' Rs ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function parseBarcodes(lines: OcrLine[], scannedBarcode?: string): LabelSuggestion[] {
  const out: LabelSuggestion[] = [];
  if (scannedBarcode && scannedBarcode.trim()) {
    out.push({
      field: 'barcode',
      value: scannedBarcode.trim(),
      confidence: 1,
      source: 'label',
      evidence: 'Scanner',
    });
  }
  for (const line of lines) {
    const tokens = line.text.split(/[^A-Za-z0-9]+/).filter((t) => t.length >= 8 && t.length <= 14);
    const collapsed = line.text.replace(/[^A-Za-z0-9]/g, '');
    if (collapsed.length === 8 || collapsed.length === 12 || collapsed.length === 13) {
      tokens.push(collapsed);
    }
    for (const rawTok of tokens) {
      const norm = normalizeNumericToken(rawTok);
      if (/^\d{8}$|^\d{12}$|^\d{13}$/.test(norm) && isValidGtinChecksum(norm)) {
        if (!out.some((x) => x.value === norm)) {
          out.push({
            field: 'barcode',
            value: norm,
            confidence: rawTok === norm ? 0.94 : 0.84,
            source: 'label',
            evidence: line.text.slice(0, 32),
          });
        }
      }
    }
  }
  return out;
}

function parseMrps(lines: OcrLine[]): LabelSuggestion[] {
  const candidates: Array<{ paise: number; conf: number; evidence: string }> = [];
  for (const line of lines) {
    const clean = normalizeLabelText(line.text);
    const hasMrpKey = /\bMRP\b|Incl\.?\s*of\s*all\s*taxes|₹|\bRs\b/i.test(clean);
    if (!hasMrpKey) continue;
    // Strip dates like 12/2025 or 08-12-2026
    const withoutDates = clean.replace(/\b\d{1,2}[/-]\d{1,2}([/-]\d{2,4})?\b/g, ' ');
    const matches = [
      ...withoutDates.matchAll(/(?:MRP\s*(?:Rs|₹)?|Rs|₹)\s*[:\-.,]?\s*([0-9OlISsBb,.]{2,10})/gi),
    ];
    for (const m of matches) {
      let rawNum = normalizeNumericToken(m[1]!).replace(/,/g, '');
      // Handle OCR dropping decimal before trailing '00' like '599 00' or '59900' on 5-6 digit MRP
      if (/^\d{5,6}$/.test(rawNum) && rawNum.endsWith('00')) {
        const candidateWhole = Number.parseInt(rawNum.slice(0, -2), 10);
        if (candidateWhole >= 20 && candidateWhole <= 20_000) {
          rawNum = String(candidateWhole);
        }
      }
      const val = Number.parseFloat(rawNum);
      if (Number.isFinite(val) && val >= 20 && val <= 100_000) {
        const paise = Math.round(val * 100);
        const nearKeyword = /\bMRP\b/i.test(m[0]!) ? 0.92 : 0.8;
        candidates.push({ paise, conf: nearKeyword, evidence: line.text.slice(0, 32) });
      }
    }
  }
  candidates.sort((a, b) => b.conf - a.conf);
  const seen = new Set<number>();
  const out: LabelSuggestion[] = [];
  for (const c of candidates) {
    if (seen.has(c.paise)) continue;
    seen.add(c.paise);
    out.push({
      field: 'mrpPaise',
      value: c.paise,
      confidence: c.conf,
      source: 'label',
      evidence: c.evidence,
      display: String(Math.round(c.paise / 100)),
    });
  }
  return out;
}

function isValidSizeValue(sys: string, val: string): boolean {
  const num = Number.parseFloat(val);
  if (!Number.isFinite(num)) return false;
  if (sys === 'EU' || sys === 'EUR') return num >= 16 && num <= 50;
  if (sys === 'UK' || sys === 'IND') return num >= 1 && num <= 15;
  if (sys === 'US') return num >= 1 && num <= 16;
  return num >= 1 && num <= 50;
}

function parseSizes(lines: OcrLine[], businessType: BusinessType): LabelSuggestion[] {
  const out: LabelSuggestion[] = [];
  const seen = new Set<string>();

  for (const line of lines) {
    // Shoe & general size patterns: UK 8, UK-8, EUR 42, US 9, Size: 9, 8.5, 10C
    const sysMatches = [
      ...line.text.matchAll(
        /\b(UK|IND|EUR|EU|US)\s*[:\-/]?\s*([0-9OlIS]{1,2}(?:\.[05])?[CK]?)\b/gi,
      ),
    ];
    for (const m of sysMatches) {
      const sysRaw = m[1]!.toUpperCase();
      const sys = sysRaw === 'EUR' ? 'EU' : sysRaw;
      const val = normalizeNumericToken(m[2]!.toUpperCase());
      if (!isValidSizeValue(sys, val)) continue;
      const formatted = `${sys} ${val}`;
      if (!seen.has(formatted)) {
        seen.add(formatted);
        out.push({
          field: 'size',
          value: formatted,
          confidence: 0.9,
          source: 'label',
          evidence: m[0]!,
        });
      }
    }

    const kwMatches = [
      ...line.text.matchAll(/\b(?:SIZE|SZ)\s*[:-]?\s*([0-9OlIS]{1,2}(?:\.[05])?[CK]?)\b/gi),
    ];
    for (const m of kwMatches) {
      const val = normalizeNumericToken(m[1]!.toUpperCase());
      if (!isValidSizeValue('SIZE', val)) continue;
      const formatted = businessType === 'shoe' ? `UK ${val}` : val;
      if (!seen.has(formatted)) {
        seen.add(formatted);
        out.push({
          field: 'size',
          value: formatted,
          confidence: 0.8,
          source: 'label',
          evidence: m[0]!,
        });
      }
    }

    if (businessType === 'cosmetics' || businessType === 'general') {
      const volMatches = [...line.text.matchAll(/\b(\d{1,4})\s*(ml|gm|g|kg|l)\b/gi)];
      for (const m of volMatches) {
        const formatted = `${m[1]} ${m[2]!.toLowerCase()}`;
        if (!seen.has(formatted)) {
          seen.add(formatted);
          out.push({
            field: 'size',
            value: formatted,
            confidence: 0.85,
            source: 'label',
            evidence: m[0]!,
          });
        }
      }
    }
  }
  return out;
}

function matchColorAlias(token: string): { name: string; hex: string } | null {
  const clean = token.trim().toLowerCase();
  if (!clean) return null;
  for (const [name, info] of Object.entries(dictionaries.colors)) {
    if (info.aliases.some((a) => a.toLowerCase() === clean)) {
      return { name, hex: info.hex };
    }
  }
  return null;
}

function parseColors(lines: OcrLine[]): LabelSuggestion[] {
  const out: LabelSuggestion[] = [];
  const seen = new Set<string>();

  for (const line of lines) {
    const kwMatch = line.text.match(/(?:COLOUR|COLOR|COLR|COL|रंग|রং|ରଙ୍ଗ)\s*[:-]?\s*([^\n,|]+)/i);
    if (kwMatch) {
      const rawChunk = kwMatch[1]!.trim();
      const parts = rawChunk
        .split(/[/\-+&]/)
        .map((p) => p.trim())
        .filter(Boolean);
      const matched = parts
        .map(matchColorAlias)
        .filter((x): x is { name: string; hex: string } => Boolean(x));
      if (matched.length > 0) {
        const combined = matched.map((m) => m.name).join('/');
        if (!seen.has(combined)) {
          seen.add(combined);
          out.push({
            field: 'color',
            value: combined,
            confidence: 0.9,
            source: 'label',
            evidence: kwMatch[0]!.slice(0, 32),
            hex: matched[0]!.hex,
          });
        }
      }
    }

    // Dictionary fallback scan across tokens
    const words = line.text.split(/[\s,;/|-]+/);
    for (const w of words) {
      const hit = matchColorAlias(w);
      if (hit && !seen.has(hit.name)) {
        seen.add(hit.name);
        out.push({
          field: 'color',
          value: hit.name,
          confidence: 0.74,
          source: 'dictionary',
          evidence: w,
          hex: hit.hex,
        });
      }
    }
  }
  return out;
}

function parseBrands(lines: OcrLine[], learnedVocab: LearnedVocabEntry[]): LabelSuggestion[] {
  const learnedBrands = learnedVocab
    .filter((v) => v.kind === 'brand')
    .sort((a, b) => b.usesCount - a.usesCount)
    .map((v) => v.value);

  const allBrands = [...new Set([...learnedBrands, ...brands])];
  const learnedSet = new Set(learnedBrands.map((b) => b.toLowerCase()));
  const out: LabelSuggestion[] = [];
  const seen = new Set<string>();

  for (const line of lines) {
    const words = line.text.split(/[\s,;|:/-]+/).filter((w) => w.length >= 3);
    for (const w of words) {
      const wl = w.toLowerCase();
      for (const b of allBrands) {
        const bl = b.toLowerCase();
        if (wl === bl) {
          if (!seen.has(bl)) {
            seen.add(bl);
            const isLearned = learnedSet.has(bl);
            out.push({
              field: 'brand',
              value: b,
              confidence: isLearned ? 0.96 : 0.92,
              source: isLearned ? 'learned' : 'dictionary',
              evidence: w,
            });
          }
        } else if (bl.length >= 4 && Math.abs(wl.length - bl.length) <= 2) {
          const maxDist = bl.length >= 6 ? 2 : 1;
          const dist = levenshteinDistance(wl, bl);
          if (dist <= maxDist && !seen.has(bl)) {
            seen.add(bl);
            out.push({
              field: 'brand',
              value: b,
              confidence: dist === 1 ? 0.82 : 0.72,
              source: learnedSet.has(bl) ? 'learned' : 'dictionary',
              evidence: w,
            });
          }
        }
      }
    }
  }

  // Fallback: top capitalized line as low-confidence candidate
  if (out.length === 0 && lines.length > 0) {
    const top = [...lines].sort((a, b) => a.bbox.y0 - b.bbox.y0)[0]!;
    const token = top.text.trim().split(/\s+/).slice(0, 2).join(' ');
    if (token.length >= 2 && /^[A-Z]/.test(token)) {
      out.push({
        field: 'brand',
        value: token,
        confidence: 0.55,
        source: 'label',
        evidence: top.text.slice(0, 32),
      });
    }
  }
  return out.sort((a, b) => b.confidence - a.confidence);
}

function parseArticleAndName(
  lines: OcrLine[],
  brandSuggestion?: LabelSuggestion,
): { articles: LabelSuggestion[]; names: LabelSuggestion[] } {
  const articles: LabelSuggestion[] = [];
  for (const line of lines) {
    const m = line.text.match(
      /(?:ARTICLE|ART\.?\s*NO\.?|STYLE|MODEL|DESIGN\s*NO\.?|CODE)\s*[:-]?\s*([A-Z0-9][A-Z0-9-/]{2,18})/i,
    );
    if (m) {
      articles.push({
        field: 'article',
        value: m[1]!.trim(),
        confidence: 0.88,
        source: 'label',
        evidence: m[0]!,
      });
    }
  }

  const names: LabelSuggestion[] = [];
  const brandStr = brandSuggestion ? String(brandSuggestion.value) : '';
  const articleStr = articles[0] ? String(articles[0].value) : '';

  if (brandStr && articleStr) {
    names.push({
      field: 'name',
      value: `${brandStr} ${articleStr}`,
      confidence: 0.84,
      source: 'label',
      evidence: `${brandStr} + ${articleStr}`,
    });
  }

  // Also inspect tallest remaining descriptive line
  const candidateLines = lines
    .filter((l) => {
      const t = l.text.trim();
      if (t.length < 3) return false;
      if (/^(MRP|Rs|₹|SIZE|UK|EU|US|COLOUR|COLOR|\d{8,13}$)/i.test(t)) return false;
      return true;
    })
    .sort((a, b) => b.bbox.y1 - b.bbox.y0 - (a.bbox.y1 - a.bbox.y0));

  for (const cl of candidateLines.slice(0, 2)) {
    const clean = cl.text.trim();
    const val =
      brandStr && !clean.toLowerCase().includes(brandStr.toLowerCase())
        ? `${brandStr} ${clean}`
        : clean;
    if (!names.some((n) => n.value === val)) {
      names.push({
        field: 'name',
        value: val.slice(0, 60),
        confidence: 0.74,
        source: 'label',
        evidence: clean.slice(0, 32),
      });
    }
  }

  return { articles, names };
}

function parseCategories(
  lines: OcrLine[],
  categories: Array<{ id: string; name: string }>,
): LabelSuggestion[] {
  if (categories.length === 0) return [];
  const fullText = lines.map((l) => l.text.toLowerCase()).join(' ');
  const out: LabelSuggestion[] = [];

  for (const cat of categories) {
    const catLower = cat.name.toLowerCase();
    for (const [key, keywords] of Object.entries(dictionaries.categories)) {
      const catMatchesKey =
        catLower.includes(key) || keywords.some((kw) => catLower.includes(kw.toLowerCase()));
      if (!catMatchesKey) continue;
      const textHit = keywords.find((kw) => fullText.includes(kw.toLowerCase()));
      if (textHit) {
        out.push({
          field: 'categoryId',
          value: cat.id,
          display: cat.name,
          confidence: 0.82,
          source: 'dictionary',
          evidence: textHit,
        });
        break;
      }
    }
  }
  return out;
}

function parseSegment(lines: OcrLine[]): LabelSuggestion[] {
  const fullText = lines.map((l) => l.text.toLowerCase()).join(' ');
  for (const [seg, keywords] of Object.entries(dictionaries.segments)) {
    const hit = keywords.find((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(fullText));
    if (hit) {
      return [
        {
          field: 'segment',
          value: seg,
          confidence: 0.78,
          source: 'dictionary',
          evidence: hit,
        },
      ];
    }
  }
  return [];
}

export function parseLabel(ocr: OcrResult, options: ParseLabelOptions): ParsedLabelResult {
  const threshold = options.confidenceThreshold ?? DEFAULT_LABEL_CONFIDENCE_THRESHOLD;
  const lines = ocr.lines.filter((l) => l.text.trim().length > 0);

  const barcodes = parseBarcodes(lines, options.scannedBarcode);
  const mrps = parseMrps(lines);
  const sizes = parseSizes(lines, options.businessType);
  const colors = parseColors(lines);
  const brandList = parseBrands(lines, options.learnedVocab ?? []);
  const { articles, names } = parseArticleAndName(lines, brandList[0]);
  const cats = parseCategories(lines, options.categories ?? []);
  const segs = parseSegment(lines);

  const grouped: Record<LabelFieldName, LabelSuggestion[]> = {
    barcode: barcodes,
    mrpPaise: mrps,
    size: sizes,
    color: colors,
    brand: brandList,
    article: articles,
    name: names,
    categoryId: cats,
    segment: segs,
  };

  const filled: Partial<Record<LabelFieldName, LabelSuggestion>> = {};
  const alternatives: Partial<Record<LabelFieldName, LabelSuggestion[]>> = {};
  const allSuggestions: LabelSuggestion[] = [];

  for (const [field, list] of Object.entries(grouped) as Array<
    [LabelFieldName, LabelSuggestion[]]
  >) {
    if (list.length === 0) continue;
    allSuggestions.push(...list);
    const best = list[0]!;
    if (best.confidence >= threshold) {
      filled[field] = best;
      if (list.length > 1) {
        alternatives[field] = list.slice(1, 4);
      }
    } else {
      alternatives[field] = list.slice(0, 3);
    }
  }

  return { filled, alternatives, allSuggestions };
}
