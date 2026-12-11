import { generateUuidV7 } from '@tillivo/shared';
import { db, type LocalStockMovement, type StockMovementReason } from '../../lib/db';
import { enqueueOutbox } from '../sync/syncEngine';

export interface RecordStockMovementInput {
  businessId: string;
  variantId: string;
  qtyDelta: number;
  reason: StockMovementReason;
  note?: string;
  userId: string;
  deviceId?: string | null;
}

export interface CsvImportResult {
  applied: number;
  skipped: number;
  errors: string[];
}

export const STOCK_CSV_TEMPLATE = 'barcode,qty,note\n8901234567890,10,Opening stock\n';

export const stockRepo = {
  async getVariantOnHand(variantId: string): Promise<number> {
    const rows = await db.stockMovements.where('variantId').equals(variantId).toArray();
    return rows.reduce((sum, r) => sum + r.qtyDelta, 0);
  },

  async recordMovement(input: RecordStockMovementInput): Promise<LocalStockMovement> {
    if (!Number.isSafeInteger(input.qtyDelta) || input.qtyDelta === 0) {
      throw new RangeError('qtyDelta must be a non-zero integer');
    }
    const now = new Date().toISOString();
    const movement: LocalStockMovement = {
      id: generateUuidV7(),
      businessId: input.businessId,
      variantId: input.variantId,
      qtyDelta: input.qtyDelta,
      reason: input.reason,
      refId: null,
      note: input.note?.trim() ?? '',
      createdBy: input.userId,
      deviceId: input.deviceId ?? null,
      createdAt: now,
      updatedAt: now,
    };

    await db.transaction('rw', [db.stockMovements, db.outbox], async () => {
      await db.stockMovements.put(movement);
      await enqueueOutbox(
        db,
        'stock_movements',
        'insert',
        movement.id,
        movement as unknown as Record<string, unknown>,
      );
    });

    return movement;
  },

  async applyStockCount(
    businessId: string,
    userId: string,
    counts: Array<{ variantId: string; expectedQty: number; countedQty: number }>,
  ): Promise<number> {
    const diffs = counts
      .map((c) => ({ ...c, delta: c.countedQty - c.expectedQty }))
      .filter((c) => c.delta !== 0);

    if (diffs.length === 0) return 0;

    const now = new Date().toISOString();
    await db.transaction('rw', [db.stockMovements, db.outbox], async () => {
      for (const item of diffs) {
        const movement: LocalStockMovement = {
          id: generateUuidV7(),
          businessId,
          variantId: item.variantId,
          qtyDelta: item.delta,
          reason: 'adjust',
          refId: null,
          note: `Stock count (${item.expectedQty} -> ${item.countedQty})`,
          createdBy: userId,
          deviceId: null,
          createdAt: now,
          updatedAt: now,
        };
        await db.stockMovements.put(movement);
        await enqueueOutbox(
          db,
          'stock_movements',
          'insert',
          movement.id,
          movement as unknown as Record<string, unknown>,
        );
      }
    });

    return diffs.length;
  },

  async importOpeningStockCsv(
    businessId: string,
    userId: string,
    csvText: string,
  ): Promise<CsvImportResult> {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      return { applied: 0, skipped: 0, errors: [] };
    }

    const startIdx = lines[0]?.toLowerCase().startsWith('barcode') ? 1 : 0;
    let applied = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (let i = startIdx; i < lines.length; i++) {
      const cols = (lines[i] ?? '').split(',').map((c) => c.trim());
      const barcode = cols[0] ?? '';
      const qty = Number.parseInt(cols[1] ?? '', 10);
      const note = cols[2] ?? 'CSV import';

      if (!barcode || !Number.isSafeInteger(qty) || qty === 0) {
        skipped++;
        errors.push(`Row ${i + 1}: invalid barcode or qty`);
        continue;
      }

      // Deleted items keep their old barcode; stock always goes to the active item.
      const variant = await db.variants
        .where('[businessId+barcode]')
        .equals([businessId, barcode])
        .filter((v) => v.active)
        .first();
      if (!variant) {
        skipped++;
        errors.push(`Row ${i + 1}: barcode ${barcode} not found`);
        continue;
      }

      await this.recordMovement({
        businessId,
        variantId: variant.id,
        qtyDelta: qty,
        reason: 'opening',
        note,
        userId,
      });
      applied++;
    }

    return { applied, skipped, errors };
  },
};
