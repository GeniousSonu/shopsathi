import MiniSearch from 'minisearch';
import { barcodeCandidates, normalizeBarcode } from './barcode.js';

export interface SearchableVariantDoc {
  id: string; // variantId
  productId: string;
  businessId: string;
  productName: string;
  brand: string;
  modelNo?: string;
  description?: string;
  categoryId: string | null;
  categoryName: string;
  sku: string;
  barcode: string;
  barcodeNorm?: string | null;
  size?: string;
  color?: string;
  extraAttributes?: string;
  pricePaise: number;
  mrpPaise: number;
  minPricePaise: number;
  costPaise?: number;
  imageId?: string | null;
  imageDataUrl?: string | null;
  onHand: number;
  active: boolean;
  quickSell?: boolean;
  salesCount?: number;
  lastSoldAt?: number;
}

export interface SearchFilters {
  categoryId?: string;
  inStockOnly?: boolean;
  size?: string;
  color?: string;
  limit?: number;
}

const COLOR_ALIAS_GROUPS: readonly (readonly string[])[] = [
  ['black', 'blk', 'काला', 'काली', 'काले', 'কালো', 'କଳା'],
  ['white', 'wht', 'सफेद', 'सफ़ेद', 'সাদা', 'ଧଳା'],
  ['brown', 'brn', 'भूरा', 'भूरी', 'বাদামী', 'ବାଦାମୀ'],
  ['blue', 'blu', 'नीला', 'नीली', 'নীল', 'ନୀଳ'],
  ['navy', 'नेवी', 'নেভি'],
  ['red', 'लाल', 'লাল', 'ଲାଲ୍'],
  ['green', 'grn', 'हरा', 'हरी', 'সবুজ', 'ସବୁଜ'],
  ['yellow', 'ylw', 'पीला', 'पीली', 'হলুদ', 'ହଳଦିଆ'],
  ['grey', 'gray', 'gry', 'ग्रे', 'स्लेटी', 'ধূসর', 'ଧୂସର'],
  ['pink', 'pnk', 'गुलाबी', 'গোলাপি', 'ଗୋଲାପୀ'],
  ['gold', 'golden', 'सुनहरा', 'गोल्ड', 'সোনালি', 'ସୁନେଲି'],
  ['silver', 'slv', 'सिल्वर', 'चांदी', 'রুপোলি', 'ରୂପା'],
  ['tan', 'टैन', 'ট্যান'],
  ['maroon', 'मैरून', 'মেরুন'],
  ['beige', 'cream', 'बेज', 'क्रीम', 'ক্রিম'],
];

const COLOR_ALIAS_LOOKUP = new Map<string, string[]>();
for (const group of COLOR_ALIAS_GROUPS) {
  const normalizedGroup = group.map((w) => w.normalize('NFKC').toLowerCase());
  for (const word of normalizedGroup) {
    COLOR_ALIAS_LOOKUP.set(word, normalizedGroup);
  }
}

export function foldSearchText(text: string): string {
  return text.normalize('NFKC').toLowerCase().trim();
}

const wordSegmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'word' })
    : null;

export function tokenizeSearchText(text: string): string[] {
  const folded = foldSearchText(text);
  if (!folded) return [];

  const tokens: string[] = [];
  if (wordSegmenter) {
    for (const seg of wordSegmenter.segment(folded)) {
      if (seg.isWordLike) {
        tokens.push(seg.segment);
      }
    }
  } else {
    for (const part of folded.split(/[\s/_,.-]+/)) {
      if (part) tokens.push(part);
    }
  }
  return tokens;
}

function expandColorText(color: string | undefined): string {
  if (!color) return '';
  const tokens = tokenizeSearchText(color);
  const expanded = new Set<string>(tokens);
  for (const t of tokens) {
    const group = COLOR_ALIAS_LOOKUP.get(t);
    if (group) {
      for (const alias of group) expanded.add(alias);
    }
  }
  return Array.from(expanded).join(' ');
}

/**
 * Strips noise words from size queries like "uk 8" -> "8", "size 9" -> "9"
 */
function normalizeQueryTokens(query: string): string[] {
  const raw = tokenizeSearchText(query);
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const tok = raw[i]!;
    if (
      (tok === 'uk' || tok === 'eu' || tok === 'us' || tok === 'size' || tok === 'sz') &&
      i + 1 < raw.length
    ) {
      continue;
    }
    out.push(tok);
  }
  return out;
}

interface IndexedDoc {
  id: string;
  name: string;
  brand: string;
  modelNo: string;
  description: string;
  sku: string;
  barcodes: string;
  size: string;
  color: string;
  categoryName: string;
  extra: string;
}

function toIndexedDoc(doc: SearchableVariantDoc): IndexedDoc {
  const codes = new Set<string>();
  if (doc.barcode) {
    codes.add(foldSearchText(doc.barcode));
    for (const c of barcodeCandidates(doc.barcode)) codes.add(foldSearchText(c));
  }
  if (doc.barcodeNorm) codes.add(foldSearchText(doc.barcodeNorm));
  if (doc.sku) codes.add(foldSearchText(doc.sku));

  return {
    id: doc.id,
    name: doc.productName,
    brand: doc.brand,
    modelNo: doc.modelNo ?? '',
    description: doc.description ?? '',
    sku: doc.sku,
    barcodes: Array.from(codes).join(' '),
    size: doc.size ?? '',
    color: expandColorText(doc.color),
    categoryName: doc.categoryName,
    extra: doc.extraAttributes ?? '',
  };
}

export class ProductSearchEngine {
  private docsById = new Map<string, SearchableVariantDoc>();
  private barcodeMap = new Map<string, string[]>(); // normalized code -> variantIds
  private mini: MiniSearch<IndexedDoc>;

  constructor() {
    this.mini = new MiniSearch<IndexedDoc>({
      fields: [
        'name',
        'brand',
        'modelNo',
        'sku',
        'barcodes',
        'size',
        'color',
        'categoryName',
        'description',
        'extra',
      ],
      storeFields: ['id'],
      tokenize: (text) => tokenizeSearchText(text),
      processTerm: (term) => foldSearchText(term),
    });
  }

  private indexBarcodeKeys(doc: SearchableVariantDoc): void {
    const keys = new Set<string>();
    if (doc.barcode) {
      for (const c of barcodeCandidates(doc.barcode)) keys.add(foldSearchText(c));
    }
    if (doc.barcodeNorm) keys.add(foldSearchText(doc.barcodeNorm));
    if (doc.sku) keys.add(foldSearchText(doc.sku));
    for (const k of keys) {
      const list = this.barcodeMap.get(k) ?? [];
      if (!list.includes(doc.id)) list.push(doc.id);
      this.barcodeMap.set(k, list);
    }
  }

  replaceAll(docs: SearchableVariantDoc[]): void {
    this.docsById.clear();
    this.barcodeMap.clear();
    this.mini.removeAll();

    const activeDocs: IndexedDoc[] = [];
    for (const doc of docs) {
      if (!doc.active) continue;
      this.docsById.set(doc.id, doc);
      this.indexBarcodeKeys(doc);
      activeDocs.push(toIndexedDoc(doc));
    }
    if (activeDocs.length > 0) {
      this.mini.addAll(activeDocs);
    }
  }

  upsert(doc: SearchableVariantDoc): void {
    this.remove(doc.id);
    if (!doc.active) return;
    this.docsById.set(doc.id, doc);
    this.indexBarcodeKeys(doc);
    this.mini.add(toIndexedDoc(doc));
  }

  remove(variantId: string): void {
    const prev = this.docsById.get(variantId);
    if (!prev) return;
    this.docsById.delete(variantId);
    try {
      this.mini.discard(variantId);
    } catch {
      // ignore if missing
    }
    for (const [k, ids] of this.barcodeMap.entries()) {
      const filtered = ids.filter((id) => id !== variantId);
      if (filtered.length === 0) this.barcodeMap.delete(k);
      else this.barcodeMap.set(k, filtered);
    }
  }

  size(): number {
    return this.docsById.size;
  }

  findExactBarcodeOrSku(rawCode: string): SearchableVariantDoc[] {
    const candidates = barcodeCandidates(rawCode);
    const seen = new Set<string>();
    const out: SearchableVariantDoc[] = [];
    for (const c of candidates) {
      const ids = this.barcodeMap.get(foldSearchText(c));
      if (!ids) continue;
      for (const id of ids) {
        if (seen.has(id)) continue;
        seen.add(id);
        const doc = this.docsById.get(id);
        if (doc && doc.active) out.push(doc);
      }
    }
    return out;
  }

  getQuickPicks(filters: SearchFilters = {}): SearchableVariantDoc[] {
    const limit = filters.limit ?? 12;
    const all = Array.from(this.docsById.values()).filter((d) => this.matchesFilters(d, filters));
    all.sort((a, b) => {
      const aStock = a.onHand > 0 ? 1 : 0;
      const bStock = b.onHand > 0 ? 1 : 0;
      if (aStock !== bStock) return bStock - aStock;
      const aQuick = a.quickSell ? 1 : 0;
      const bQuick = b.quickSell ? 1 : 0;
      if (aQuick !== bQuick) return bQuick - aQuick;
      const aSales = a.salesCount ?? 0;
      const bSales = b.salesCount ?? 0;
      if (aSales !== bSales) return bSales - aSales;
      return (
        (b.lastSoldAt ?? 0) - (a.lastSoldAt ?? 0) || a.productName.localeCompare(b.productName)
      );
    });
    return all.slice(0, limit);
  }

  private matchesFilters(doc: SearchableVariantDoc, filters: SearchFilters): boolean {
    if (!doc.active) return false;
    if (filters.categoryId && doc.categoryId !== filters.categoryId) return false;
    if (filters.inStockOnly && doc.onHand <= 0) return false;
    if (filters.size && foldSearchText(doc.size ?? '') !== foldSearchText(filters.size))
      return false;
    if (filters.color) {
      const expanded = expandColorText(doc.color);
      const target = foldSearchText(filters.color);
      if (!expanded.includes(target)) return false;
    }
    return true;
  }

  search(query: string, filters: SearchFilters = {}): SearchableVariantDoc[] {
    const limit = filters.limit ?? 40;
    const trimmed = query.trim();
    if (!trimmed) {
      return this.getQuickPicks({ ...filters, limit });
    }

    // 1. Numeric 6+ digits or exact barcode/SKU match first
    const normCode = normalizeBarcode(trimmed);
    if (normCode) {
      const exact = this.findExactBarcodeOrSku(normCode).filter((d) =>
        this.matchesFilters(d, filters),
      );
      if (exact.length > 0 && (/^\d{6,}$/.test(normCode) || exact.length === 1)) {
        return exact.slice(0, limit);
      }
    }

    // 2. Multi-token AND search with prefix + 1-edit fuzzy on tokens >= 5 chars
    const tokens = normalizeQueryTokens(trimmed);
    if (tokens.length === 0) return [];

    const runTokenPass = (allowFuzzy: boolean) => {
      const tokenResults = tokens.map((tok) => {
        const colorGroup = COLOR_ALIAS_LOOKUP.get(tok);
        const queryText = colorGroup ? colorGroup.join(' ') : tok;
        const combineWith = colorGroup ? 'OR' : 'AND';
        const hits = this.mini.search(queryText, {
          combineWith,
          prefix: !/^\d{1,3}$/.test(tok),
          fuzzy: allowFuzzy && tok.length >= 5 ? 0.2 : false,
          boost: { barcodes: 5, sku: 4, name: 3, brand: 2.5, modelNo: 2, size: 1.5, color: 1.5 },
        });
        return new Map(hits.map((h) => [String(h.id), h.score]));
      });

      // Intersect all token hit maps (multi-token AND)
      const firstMap = tokenResults[0]!;
      const scored: Array<{ doc: SearchableVariantDoc; score: number }> = [];
      for (const [id, baseScore] of firstMap.entries()) {
        let totalScore = baseScore;
        let matchedAll = true;
        for (let i = 1; i < tokenResults.length; i++) {
          const s = tokenResults[i]!.get(id);
          if (s === undefined) {
            matchedAll = false;
            break;
          }
          totalScore += s;
        }
        if (!matchedAll) continue;
        const doc = this.docsById.get(id);
        if (!doc || !this.matchesFilters(doc, filters)) continue;

        const stockBoost = doc.onHand > 0 ? 1.25 : 0.7;
        const salesBoost = 1 + Math.min(0.5, (doc.salesCount ?? 0) * 0.02);
        scored.push({ doc, score: totalScore * stockBoost * salesBoost });
      }
      return scored;
    };

    let scored = runTokenPass(false);
    if (scored.length === 0 && tokens.some((t) => t.length >= 5)) {
      scored = runTokenPass(true);
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((s) => s.doc);
  }
}
