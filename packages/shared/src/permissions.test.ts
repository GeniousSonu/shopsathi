import { describe, expect, it } from 'vitest';
import {
  canApplyDiscountPercent,
  hasPermission,
  ROLE_PRESETS,
  type MembershipAuthContext,
} from './permissions.js';
import { generateShopCode, getPreloadedCategories } from './categories.js';

describe('permissions', () => {
  it('enforces role presets and inactive memberships', () => {
    const cashier: MembershipAuthContext = {
      role: 'cashier',
      active: true,
      permissions: ROLE_PRESETS.cashier,
      maxDiscountPercent: 10,
    };

    expect(hasPermission(cashier, 'can_bill')).toBe(true);
    expect(hasPermission(cashier, 'can_view_cost_profit')).toBe(false);
    expect(hasPermission(cashier, 'can_manage_staff')).toBe(false);
    expect(canApplyDiscountPercent(cashier, 10)).toBe(true);
    expect(canApplyDiscountPercent(cashier, 15)).toBe(false);

    const disabledCashier = { ...cashier, active: false };
    expect(hasPermission(disabledCashier, 'can_bill')).toBe(false);
  });

  it('allows owner all permissions regardless of overrides', () => {
    const owner: MembershipAuthContext = {
      role: 'owner',
      active: true,
      permissions: { can_view_cost_profit: false },
      maxDiscountPercent: 100,
    };
    expect(hasPermission(owner, 'can_view_cost_profit')).toBe(true);
    expect(hasPermission(owner, 'can_manage_businesses')).toBe(true);
  });
});

describe('categories and shop code', () => {
  it('returns preloaded categories for shoe and nursery', () => {
    expect(getPreloadedCategories('shoe')).toContain('Sandals');
    expect(getPreloadedCategories('nursery')).toContain('Seeds');
  });

  it('generates clean uppercase shop codes', () => {
    expect(generateShopCode('Railway Shoes', '01')).toBe('RAI01');
    expect(generateShopCode('A')).toBe('ASS');
  });
});
