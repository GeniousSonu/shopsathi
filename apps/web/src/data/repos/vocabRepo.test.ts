import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../lib/db';
import { vocabRepo } from './vocabRepo';

describe('vocabRepo', () => {
  beforeEach(async () => {
    await db.businessVocab.clear();
    await db.outbox.clear();
    await db.syncMeta.clear();
  });

  it('learns words, increments usesCount, and enqueues outbox rows', async () => {
    await vocabRepo.learnFromSave({
      orgId: 'org-1',
      businessId: 'biz-1',
      brand: 'Campus',
      name: 'Campus Runner',
      categoryName: 'Sports Shoes',
      color: 'black',
    });
    await vocabRepo.learnFromSave({
      orgId: 'org-1',
      businessId: 'biz-1',
      brand: 'campus',
    });

    const words = await vocabRepo.listForBusiness('biz-1');
    const brandEntry = words.find((w) => w.kind === 'brand' && w.value.toLowerCase() === 'campus');
    expect(brandEntry?.usesCount).toBe(2);
    expect(await db.outbox.where('table').equals('business_vocab').count()).toBeGreaterThanOrEqual(
      4,
    );
  });

  it('resets learned words for a business and clears pending outbox entries', async () => {
    await vocabRepo.learnFromSave({
      orgId: 'org-1',
      businessId: 'biz-1',
      brand: 'Bata',
    });
    const removed = await vocabRepo.resetForBusiness('biz-1');
    expect(removed).toBe(1);
    expect(await vocabRepo.listForBusiness('biz-1')).toEqual([]);
    expect(await db.outbox.where('table').equals('business_vocab').count()).toBe(0);
  });

  it('records value-free telemetry without storing recognized text', async () => {
    await vocabRepo.recordLabelTelemetry('label_scan_completed', {
      durationMs: 120,
      filledCount: 5,
    });
    await vocabRepo.recordLabelTelemetry('label_field_result', {
      field: 'brand',
      outcome: 'accepted',
    });

    const scanMeta = await db.syncMeta.get('telemetry_label_scan_completed');
    const fieldMeta = await db.syncMeta.get('telemetry_label_field_result');
    expect(JSON.parse(scanMeta!.value)).toMatchObject({
      total: 1,
      totalFilled: 5,
      totalDurationMs: 120,
    });
    expect(JSON.parse(fieldMeta!.value)).toMatchObject({ total: 1, brand_accepted: 1 });
  });
});
