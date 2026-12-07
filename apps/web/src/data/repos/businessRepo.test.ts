import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../lib/db';
import { authRepo } from './authRepo';
import { businessRepo } from './businessRepo';
import { catalogRepo } from './catalogRepo';

describe('businessRepo M10 multi-business isolation', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('creates a second business with preloaded categories and isolates catalog data', async () => {
    const signup = await authRepo.ownerSignUp({
      shopName: 'Uncle Shoes',
      ownerName: 'Uncle',
      username: 'uncle',
      password: 'password123',
      language: 'en',
    });

    const nursery = await businessRepo.createBusiness({
      orgId: signup.session.orgId,
      name: 'Uncle Nursery',
      type: 'nursery',
    });

    await catalogRepo.saveProductAndVariant({
      businessId: signup.session.activeBusinessId,
      userId: signup.session.userId,
      categoryId: null,
      name: 'Shoe A',
      brand: 'Bata',
      imageDataUrl: null,
      quickSell: false,
      sku: 'S1',
      barcode: '1111111111',
      size: '7',
      color: 'Black',
      mrpPaise: 50000,
      pricePaise: 50000,
      minPricePaise: 40000,
      costPaise: 30000,
      reorderLevel: 5,
      openingStock: 5,
    });

    // Switch to nursery: shoe catalog is isolated, nursery categories exist
    await businessRepo.switchActiveBusiness(nursery.id);
    const session = await authRepo.getCurrentSession();
    expect(session?.activeBusinessId).toBe(nursery.id);

    const nurseryItems = await catalogRepo.listVariantsWithProducts(nursery.id, true);
    expect(nurseryItems).toHaveLength(0);

    const nurseryCats = await catalogRepo.listCategories(nursery.id);
    expect(nurseryCats.some((c) => c.name === 'Seeds')).toBe(true);
  });
});

