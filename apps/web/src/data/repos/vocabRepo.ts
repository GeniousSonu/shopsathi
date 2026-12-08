import { generateUuidV7, type LearnedVocabEntry } from '@tillivo/shared';
import { db, type LocalBusinessVocab } from '../../lib/db';
import { enqueueOutbox } from '../sync/syncEngine';

export type VocabKind = LocalBusinessVocab['kind'];

export interface LearnVocabInput {
  orgId: string;
  businessId: string;
  brand?: string;
  name?: string;
  categoryName?: string;
  color?: string;
}

export const vocabRepo = {
  async listForBusiness(businessId: string): Promise<LearnedVocabEntry[]> {
    const rows = await db.businessVocab
      .where('[businessId+kind]')
      .between([businessId, ''], [businessId, '\uffff'])
      .toArray();
    rows.sort((a, b) => b.usesCount - a.usesCount);
    const kindMap: Record<VocabKind, LearnedVocabEntry['kind']> = {
      brand: 'brand',
      color: 'colour_alias',
      category: 'category_alias',
      model: 'name_alias',
    };
    return rows.map((r) => ({
      kind: kindMap[r.kind],
      value: r.value,
      usesCount: r.usesCount,
    }));
  },

  async upsertWord(input: {
    orgId: string;
    businessId: string;
    kind: VocabKind;
    value: string;
  }): Promise<LocalBusinessVocab | null> {
    const trimmed = input.value.trim();
    if (!trimmed || trimmed.length < 2 || trimmed.length > 64) return null;

    const existing = await db.businessVocab
      .where('[businessId+kind]')
      .equals([input.businessId, input.kind])
      .filter((r) => r.value.toLowerCase() === trimmed.toLowerCase())
      .first();

    const now = new Date().toISOString();
    const row: LocalBusinessVocab = existing
      ? {
          ...existing,
          value: trimmed,
          usesCount: existing.usesCount + 1,
          updatedAt: now,
        }
      : {
          id: generateUuidV7(),
          orgId: input.orgId,
          businessId: input.businessId,
          kind: input.kind,
          value: trimmed,
          usesCount: 1,
          createdAt: now,
          updatedAt: now,
        };

    await db.transaction('rw', [db.businessVocab, db.outbox], async () => {
      await db.businessVocab.put(row);
      await enqueueOutbox(
        db,
        'business_vocab',
        'upsert',
        row.id,
        row as unknown as Record<string, unknown>,
      );
    });
    return row;
  },

  async learnFromSave(input: LearnVocabInput): Promise<void> {
    if (input.brand?.trim()) {
      await this.upsertWord({
        orgId: input.orgId,
        businessId: input.businessId,
        kind: 'brand',
        value: input.brand,
      });
    }
    if (input.name?.trim()) {
      await this.upsertWord({
        orgId: input.orgId,
        businessId: input.businessId,
        kind: 'model',
        value: input.name,
      });
    }
    if (input.categoryName?.trim()) {
      await this.upsertWord({
        orgId: input.orgId,
        businessId: input.businessId,
        kind: 'category',
        value: input.categoryName,
      });
    }
    if (input.color?.trim()) {
      await this.upsertWord({
        orgId: input.orgId,
        businessId: input.businessId,
        kind: 'color',
        value: input.color,
      });
    }
  },

  async resetForBusiness(businessId: string): Promise<number> {
    const rows = await db.businessVocab.where('businessId').equals(businessId).toArray();
    const ids = new Set(rows.map((r) => r.id));
    await db.transaction('rw', [db.businessVocab, db.outbox], async () => {
      await db.businessVocab.where('businessId').equals(businessId).delete();
      const outboxRows = await db.outbox.where('table').equals('business_vocab').toArray();
      const toDelete = outboxRows.filter((o) => ids.has(o.rowId)).map((o) => o.id);
      if (toDelete.length > 0) {
        await db.outbox.bulkDelete(toDelete);
      }
    });
    return rows.length;
  },

  /**
   * Records aggregate, value-free label reader telemetry locally.
   * Never stores recognized text, image bytes, or field values.
   */
  async recordLabelTelemetry(
    event: 'label_scan_completed' | 'label_field_result',
    meta: {
      durationMs?: number;
      filledCount?: number;
      field?: string;
      outcome?: 'accepted' | 'edited' | 'cleared';
    },
  ): Promise<void> {
    const key = `telemetry_${event}`;
    const existing = await db.syncMeta.get(key);
    const prev = existing?.value ? (JSON.parse(existing.value) as Record<string, number>) : {};
    const next: Record<string, number> = {
      ...prev,
      total: (prev.total ?? 0) + 1,
    };
    if (event === 'label_scan_completed' && typeof meta.filledCount === 'number') {
      next.totalFilled = (prev.totalFilled ?? 0) + meta.filledCount;
      if (typeof meta.durationMs === 'number') {
        next.totalDurationMs = (prev.totalDurationMs ?? 0) + Math.round(meta.durationMs);
      }
    }
    if (event === 'label_field_result' && meta.field && meta.outcome) {
      const counterKey = `${meta.field}_${meta.outcome}`;
      next[counterKey] = (prev[counterKey] ?? 0) + 1;
    }
    await db.syncMeta.put({
      key,
      value: JSON.stringify(next),
      updatedAt: new Date().toISOString(),
    });
  },
};
