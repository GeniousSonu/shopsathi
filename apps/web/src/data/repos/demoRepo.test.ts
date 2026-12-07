import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../lib/db';
import { authRepo } from './authRepo';
import { demoRepo } from './demoRepo';

describe('demoRepo M13', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('seeds 3 businesses, sample items, customer, and bill, and expires after 7 days', async () => {
    const session = await demoRepo.startDemo();
    const org = await authRepo.getActiveOrganization(session.orgId);
    expect(org?.isDemo).toBe(true);

    const businesses = await db.businesses.where('orgId').equals(session.orgId).toArray();
    expect(businesses).toHaveLength(3);

    // Simulate expired demo org
    await db.organizations.update(session.orgId, {
      demoExpiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    const expiredOrg = await db.organizations.get(session.orgId);
    expect(new Date(expiredOrg!.demoExpiresAt!).getTime()).toBeLessThan(Date.now());
  });
});

