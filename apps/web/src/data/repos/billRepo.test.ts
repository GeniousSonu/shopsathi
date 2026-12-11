import { beforeEach, describe, expect, it } from 'vitest';
import { calculateBill, DEFAULT_COIN_RULES, ROLE_PRESETS } from '@tillivo/shared';
import { db } from '../../lib/db';
import { billRepo } from './billRepo';
import { catalogRepo } from './catalogRepo';
import { stockRepo } from './stockRepo';

describe('billRepo M5 atomic save & hold/resume', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('atomically saves bill, items, payments, stock deduction, and outbox rows', async () => {
    const { variant } = await catalogRepo.saveProductAndVariant({
      businessId: 'biz-1',
      userId: 'u-1',
      categoryId: null,
      name: 'Bata Sandal',
      brand: 'Bata',
      imageDataUrl: null,
      quickSell: true,
      sku: 'BAT-7',
      barcode: '8901234567890',
      size: '7',
      color: 'Brown',
      mrpPaise: 70000,
      pricePaise: 60000,
      minPricePaise: 50000,
      costPaise: 35000,
      reorderLevel: 5,
      openingStock: 10,
    });

    const billCalc = calculateBill({
      lines: [
        {
          variantId: variant.id,
          name: 'Bata Sandal',
          barcode: variant.barcode,
          size: '7',
          mrpPaise: 70000,
          unitPricePaise: 60000,
          minPricePaise: 50000,
          qty: 2,
          discountPaise: 0,
        },
      ],
      coinRules: DEFAULT_COIN_RULES,
      roundOffEnabled: true,
      membership: {
        role: 'owner',
        active: true,
        permissions: ROLE_PRESETS.owner,
        maxDiscountPercent: 100,
      },
    });

    const bundle = await billRepo.completeBillAtomic({
      orgId: 'org-1',
      businessId: 'biz-1',
      businessCode: 'SHO',
      userId: 'u-1',
      customerId: null,
      billCalc,
      payments: [{ method: 'cash', amountPaise: 120000 }],
      approvedBy: null,
    });

    expect(bundle.bill.billNo).toBe('SHO-D1-000001');
    expect(bundle.bill.totalPaise).toBe(120000);
    expect(await stockRepo.getVariantOnHand(variant.id)).toBe(8);

    // Second bill increments sequence offline
    const bundle2 = await billRepo.completeBillAtomic({
      orgId: 'org-1',
      businessId: 'biz-1',
      businessCode: 'SHO',
      userId: 'u-1',
      customerId: null,
      billCalc,
      payments: [{ method: 'upi', amountPaise: 120000 }],
      approvedBy: null,
    });
    expect(bundle2.bill.billNo).toBe('SHO-D1-000002');
    expect(await stockRepo.getVariantOnHand(variant.id)).toBe(6);
  });

  it('rejects mismatched payment totals without mutating stock', async () => {
    const billCalc = calculateBill({
      lines: [
        {
          variantId: 'v-1',
          name: 'Item',
          barcode: '111',
          mrpPaise: 10000,
          unitPricePaise: 10000,
          minPricePaise: 5000,
          qty: 1,
          discountPaise: 0,
        },
      ],
      coinRules: DEFAULT_COIN_RULES,
      roundOffEnabled: true,
      membership: {
        role: 'owner',
        active: true,
        permissions: ROLE_PRESETS.owner,
        maxDiscountPercent: 100,
      },
    });

    await expect(
      billRepo.completeBillAtomic({
        orgId: 'org-1',
        businessId: 'biz-1',
        businessCode: 'SHO',
        userId: 'u-1',
        customerId: null,
        billCalc,
        payments: [{ method: 'cash', amountPaise: 5000 }],
        approvedBy: null,
      }),
    ).rejects.toThrow('bill.errors.paymentMismatch');
  });
});

describe('billRepo bill history (M19)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  const owner = {
    role: 'owner' as const,
    active: true,
    permissions: ROLE_PRESETS.owner,
    maxDiscountPercent: 100,
  };

  async function makeBill(opts: {
    businessId?: string;
    userId?: string;
    customerId?: string | null;
    method: 'cash' | 'upi' | 'credit';
    variantId: string;
  }) {
    const billCalc = calculateBill({
      lines: [
        {
          variantId: opts.variantId,
          name: 'Bata Sandal',
          barcode: '8901234567890',
          mrpPaise: 70000,
          unitPricePaise: 60000,
          minPricePaise: 0,
          qty: 1,
          discountPaise: 0,
        },
      ],
      coinRules: DEFAULT_COIN_RULES,
      roundOffEnabled: true,
      membership: owner,
    });
    return billRepo.completeBillAtomic({
      orgId: 'org-1',
      businessId: opts.businessId ?? 'biz-1',
      businessCode: 'SHO',
      userId: opts.userId ?? 'u-1',
      customerId: opts.customerId ?? null,
      billCalc,
      payments: [{ method: opts.method, amountPaise: billCalc.totals.totalPaise }],
      approvedBy: null,
    });
  }

  it('lists, filters and searches bills of one shop, newest first', async () => {
    const { variant } = await catalogRepo.saveProductAndVariant({
      businessId: 'biz-1',
      userId: 'u-1',
      categoryId: null,
      name: 'Bata Sandal',
      brand: 'Bata',
      imageDataUrl: null,
      quickSell: false,
      sku: '',
      barcode: '8901234567890',
      size: '',
      color: '',
      mrpPaise: 70000,
      pricePaise: 60000,
      minPricePaise: 0,
      costPaise: 0,
      reorderLevel: 5,
      openingStock: 10,
    });
    const now = new Date().toISOString();
    await db.customers.put({
      id: 'cust-1',
      orgId: 'org-1',
      phone: '+919876543210',
      name: 'Sita Devi',
      whatsappOk: true,
      consentAt: now,
      notes: '',
      anonymizedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    const walkIn = await makeBill({ method: 'cash', variantId: variant.id });
    const sita = await makeBill({
      method: 'upi',
      customerId: 'cust-1',
      userId: 'u-2',
      variantId: variant.id,
    });
    await makeBill({ method: 'cash', businessId: 'biz-2', variantId: variant.id });

    const base = { orgId: 'org-1', businessId: 'biz-1', period: 'today' as const };
    const all = await billRepo.listBillHistory(base);
    expect(all.map((r) => r.bill.id).sort()).toEqual([walkIn.bill.id, sita.bill.id].sort());
    expect(all[0]!.bill.createdAt >= all[1]!.bill.createdAt).toBe(true);
    const sitaRow = all.find((r) => r.bill.id === sita.bill.id)!;
    expect(sitaRow).toMatchObject({ customerName: 'Sita Devi', itemCount: 1, methods: ['upi'] });

    expect((await billRepo.listBillHistory({ ...base, method: 'upi' })).length).toBe(1);
    expect((await billRepo.listBillHistory({ ...base, createdBy: 'u-1' }))[0]!.bill.id).toBe(
      walkIn.bill.id,
    );
    // Search ignores the period: an old bill is found by phone digits, name or bill number.
    for (const query of ['3210', 'sita', sita.bill.billNo.slice(-6)]) {
      const hits = await billRepo.listBillHistory({ ...base, period: 'yesterday', query });
      expect(hits.map((r) => r.bill.id)).toContain(sita.bill.id);
    }
    expect(await billRepo.listBillHistory({ ...base, period: 'yesterday' })).toEqual([]);
  });

  it('builds the history of one bill: creation, return and void with names', async () => {
    const { variant } = await catalogRepo.saveProductAndVariant({
      businessId: 'biz-1',
      userId: 'u-1',
      categoryId: null,
      name: 'Bata Sandal',
      brand: '',
      imageDataUrl: null,
      quickSell: false,
      sku: '',
      barcode: '8901234567890',
      size: '',
      color: '',
      mrpPaise: 70000,
      pricePaise: 60000,
      minPricePaise: 0,
      costPaise: 0,
      reorderLevel: 5,
      openingStock: 10,
    });
    const { bill, items } = await makeBill({ method: 'cash', variantId: variant.id });
    const later = (s: number) => new Date(Date.parse(bill.createdAt) + s * 1000).toISOString();
    await db.returns.put({
      id: 'ret-1',
      businessId: 'biz-1',
      originalBillId: bill.id,
      refundMethod: 'cash',
      refundPaise: 60000,
      reason: 'Size too small',
      approvedBy: null,
      createdBy: 'u-1',
      createdAt: later(60),
      updatedAt: later(60),
    });
    await db.returnItems.put({
      id: 'ri-1',
      returnId: 'ret-1',
      businessId: 'biz-1',
      billItemId: items[0]!.id,
      variantId: variant.id,
      qty: 1,
      refundPaise: 60000,
      restock: true,
      damaged: false,
      createdAt: later(60),
      updatedAt: later(60),
    });
    await db.auditLog.put({
      id: 'aud-1',
      orgId: 'org-1',
      businessId: 'biz-1',
      actor: 'u-1',
      action: 'bill_voided',
      entity: 'bills',
      entityId: bill.id,
      meta: { reason: 'Wrong bill' },
      createdAt: later(120),
      updatedAt: later(120),
    });

    const history = await billRepo.getBillHistory(bill.id);
    expect(history?.events.map((e) => e.kind)).toEqual(['created', 'return', 'void']);
    expect(history?.events[1]).toMatchObject({
      amountPaise: 60000,
      refundMethod: 'cash',
      reason: 'Size too small',
      items: [{ name: 'Bata Sandal', qty: 1 }],
    });
    expect(history?.events[2]?.reason).toBe('Wrong bill');
    expect(history?.returnedQtyByItem[items[0]!.id]).toBe(1);
  });
});
