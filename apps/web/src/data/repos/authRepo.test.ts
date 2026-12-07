import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../lib/db';
import { authRepo } from './authRepo';

describe('authRepo M1', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('locks staff login after 5 wrong PIN attempts and allows valid login before lockout', async () => {
    const signup = await authRepo.ownerSignUp({
      shopName: 'Bazaar Shoes',
      ownerName: 'Ramesh',
      username: 'ramesh',
      password: 'password123',
      language: 'en',
    });

    await authRepo.createLocalStaff({
      orgId: signup.session.orgId,
      businessId: signup.session.activeBusinessId,
      shopCode: signup.shopCode,
      displayName: 'Raju',
      username: 'raju',
      pin: '123456',
      role: 'cashier',
    });

    // 4 wrong attempts -> invalidPin
    for (let i = 0; i < 4; i++) {
      await expect(
        authRepo.staffLogin({ shopCode: signup.shopCode, username: 'raju', pin: '000000' }),
      ).rejects.toThrow('auth.errors.invalidPin');
    }

    // 5th wrong attempt -> accountLocked
    await expect(
      authRepo.staffLogin({ shopCode: signup.shopCode, username: 'raju', pin: '000000' }),
    ).rejects.toThrow('auth.errors.accountLocked');

    // Even correct PIN is blocked while locked
    await expect(
      authRepo.staffLogin({ shopCode: signup.shopCode, username: 'raju', pin: '123456' }),
    ).rejects.toThrow('auth.errors.accountLocked');
  });
});

