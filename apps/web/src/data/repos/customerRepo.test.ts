import { beforeEach, describe, expect, it } from 'vitest';
import { calculateBill, DEFAULT_COIN_RULES, ROLE_PRESETS } from '@shopsathi/shared';
import { db } from '../../lib/db';
import { billRepo } from './billRepo';
import { customerRepo } from './customerRepo';

describe('customerRepo M7 & cross-shop coins', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('normalizes phone, stores consent, earns/redeems coins across two businesses, and anonymizes', async () => {
    const cust = await customerRepo.upsertCustomer({
      orgId: 'org-1',
      phone: '9876543210',
      name: 'Sita Devi',
      whatsappOk: true,
    });
    expect(cust.phone).toBe('+919876543210');
    expect(cust.consentAt).not.toBeNull();

    const ownerMembership = {
      role: 'owner' as const,
      active: true,
      permissions: ROLE_PRESETS.owner,
      maxDiscountPercent: 100,
    };

    // Bill 1 in Shop A: ₹600 -> earns 10 coins
    const calc1 = calculateBill({
      lines: [
        {
          variantId: 'v1',
          name: 'Shoe',
          barcode: '111',
          mrpPaise: 60000,
          unitPricePaise: 60000,
          minPricePaise: 50000,
          qty: 1,
          discountPaise: 0,
        },
      ],
      customerCoinBalance: 0,
      requestedRedeemCoins: 0,
      coinRules: DEFAULT_COIN_RULES,
      roundOffEnabled: true,
      membership: ownerMembership,
    });
    await billRepo.completeBillAtomic({
      orgId: 'org-1',
      businessId: 'biz-a',
      businessCode: 'SHO',
      userId: 'u-1',
      customerId: cust.id,
      billCalc: calc1,
      payments: [{ method: 'cash', amountPaise: 60000 }],
      approvedBy: null,
    });

    // Bill 2 in Shop B: ₹800, redeem 10 coins -> pays ₹790 -> earns floor(790/60) = 13 coins
    const summaryBefore = await customerRepo.getCustomerSummary('org-1', cust.id);
    expect(summaryBefore?.coinSummary.balance).toBe(10);

    const calc2 = calculateBill({
      lines: [
        {
          variantId: 'v2',
          name: 'Plant',
          barcode: '222',
          mrpPaise: 80000,
          unitPricePaise: 80000,
          minPricePaise: 70000,
          qty: 1,
          discountPaise: 0,
        },
      ],
      customerCoinBalance: 10,
      requestedRedeemCoins: 10,
      coinRules: DEFAULT_COIN_RULES,
      roundOffEnabled: true,
      membership: ownerMembership,
    });
    expect(calc2.totals.totalPaise).toBe(79000);
    expect(calc2.earnedCoins).toBe(13);

    await billRepo.completeBillAtomic({
      orgId: 'org-1',
      businessId: 'biz-b',
      businessCode: 'NUR',
      userId: 'u-1',
      customerId: cust.id,
      billCalc: calc2,
      payments: [{ method: 'upi', amountPaise: 79000 }],
      approvedBy: null,
    });

    const summaryAfter = await customerRepo.getCustomerSummary('org-1', cust.id);
    expect(summaryAfter?.coinSummary.balance).toBe(13); // 10 - 10 + 13 = 13

    // DPDP anonymize
    await customerRepo.anonymizeCustomer('org-1', cust.id, 'u-1');
    const list = await customerRepo.searchCustomers('org-1');
    expect(list).toHaveLength(0);
  });
});

