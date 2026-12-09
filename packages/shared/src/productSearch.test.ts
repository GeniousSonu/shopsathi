import { describe, expect, it } from 'vitest';
import { ProductSearchEngine, type SearchableVariantDoc } from './productSearch.js';

function makeFixtures(): SearchableVariantDoc[] {
  return [
    {
      id: 'v1',
      productId: 'p1',
      businessId: 'b1',
      productName: 'Bata Comfit Runner',
      brand: 'Bata',
      modelNo: 'ART-882',
      categoryId: 'cat-sports',
      categoryName: 'Sports',
      sku: 'BATA-882-BLK-8',
      barcode: '8901234567890',
      barcodeNorm: '8901234567890',
      size: '8',
      color: 'Black',
      pricePaise: 129900,
      mrpPaise: 149900,
      minPricePaise: 110000,
      onHand: 12,
      active: true,
      salesCount: 25,
    },
    {
      id: 'v2',
      productId: 'p1',
      businessId: 'b1',
      productName: 'Bata Comfit Runner',
      brand: 'Bata',
      modelNo: 'ART-882',
      categoryId: 'cat-sports',
      categoryName: 'Sports',
      sku: 'BATA-882-BLK-9',
      barcode: '8901234567897',
      barcodeNorm: '8901234567897',
      size: '9',
      color: 'Black',
      pricePaise: 129900,
      mrpPaise: 149900,
      minPricePaise: 110000,
      onHand: 0,
      active: true,
      salesCount: 5,
    },
    {
      id: 'v3',
      productId: 'p2',
      businessId: 'b1',
      productName: 'Campus Formal Oxford',
      brand: 'Campus',
      categoryId: 'cat-formal',
      categoryName: 'Formal',
      sku: 'CMP-OX-42',
      barcode: '012345678905',
      barcodeNorm: '012345678905',
      size: '9',
      color: 'Brown',
      pricePaise: 199900,
      mrpPaise: 229900,
      minPricePaise: 170000,
      onHand: 4,
      active: true,
      quickSell: true,
      salesCount: 10,
    },
    {
      id: 'v4',
      productId: 'p3',
      businessId: 'b1',
      productName: 'Inactive Sandal',
      brand: 'Sparx',
      categoryId: 'cat-sandals',
      categoryName: 'Sandals',
      sku: 'SPX-DEAD',
      barcode: '8905555555555',
      onHand: 10,
      pricePaise: 50000,
      mrpPaise: 50000,
      minPricePaise: 40000,
      active: false,
    },
  ];
}

describe('ProductSearchEngine', () => {
  it('supports multi-token AND, colour aliases (hi/bn/or), size parsing, typo tolerance, and barcode lookup', () => {
    const engine = new ProductSearchEngine();
    engine.replaceAll(makeFixtures());

    // Inactive excluded
    expect(engine.size()).toBe(3);
    expect(engine.search('Inactive')).toHaveLength(0);

    // Multi-token AND: colour + size + brand
    const multi = engine.search('black 8 bata');
    expect(multi.map((d) => d.id)).toEqual(['v1']);

    // Size query normalization: "uk 8"
    expect(engine.search('uk 8 bata').map((d) => d.id)).toEqual(['v1']);

    // Hindi / Bengali / Odia colour alias -> matches Black
    expect(engine.search('काला').map((d) => d.id)).toContain('v1');
    expect(engine.search('কালো').map((d) => d.id)).toContain('v1');
    expect(engine.search('କଳା').map((d) => d.id)).toContain('v1');

    // Typo tolerance on 5+ char token ("Campuz" -> "Campus")
    expect(engine.search('Campuz').map((d) => d.id)).toEqual(['v3']);

    // Exact barcode lookup including UPC-A <-> EAN-13 leading-zero candidate
    expect(engine.search('8901234567890').map((d) => d.id)).toEqual(['v1']);
    expect(engine.search('0012345678905').map((d) => d.id)).toEqual(['v3']);

    // Incremental update & delete
    engine.upsert({ ...makeFixtures()[3]!, active: true });
    expect(engine.search('Sparx').map((d) => d.id)).toEqual(['v4']);
    engine.remove('v4');
    expect(engine.search('Sparx')).toHaveLength(0);
  });
});

