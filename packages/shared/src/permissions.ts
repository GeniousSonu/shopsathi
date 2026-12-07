export const PERMISSION_KEYS = [
  'can_bill',
  'can_discount_above_limit',
  'can_sell_below_min_price',
  'can_void_bill',
  'can_return',
  'can_edit_products',
  'can_view_cost_profit',
  'can_adjust_stock',
  'can_view_all_reports',
  'can_manage_customers',
  'can_adjust_coins',
  'can_manage_staff',
  'can_manage_businesses',
  'can_export_data',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];
export type PermissionSet = Record<PermissionKey, boolean>;
export type RoleName = 'owner' | 'manager' | 'cashier';

export const ROLE_PRESETS: Record<RoleName, PermissionSet> = {
  owner: {
    can_bill: true,
    can_discount_above_limit: true,
    can_sell_below_min_price: true,
    can_void_bill: true,
    can_return: true,
    can_edit_products: true,
    can_view_cost_profit: true,
    can_adjust_stock: true,
    can_view_all_reports: true,
    can_manage_customers: true,
    can_adjust_coins: true,
    can_manage_staff: true,
    can_manage_businesses: true,
    can_export_data: true,
  },
  manager: {
    can_bill: true,
    can_discount_above_limit: true,
    can_sell_below_min_price: false,
    can_void_bill: true,
    can_return: true,
    can_edit_products: true,
    can_view_cost_profit: true,
    can_adjust_stock: true,
    can_view_all_reports: false,
    can_manage_customers: true,
    can_adjust_coins: false,
    can_manage_staff: false,
    can_manage_businesses: false,
    can_export_data: true,
  },
  cashier: {
    can_bill: true,
    can_discount_above_limit: false,
    can_sell_below_min_price: false,
    can_void_bill: false,
    can_return: false,
    can_edit_products: false,
    can_view_cost_profit: false,
    can_adjust_stock: false,
    can_view_all_reports: false,
    can_manage_customers: true,
    can_adjust_coins: false,
    can_manage_staff: false,
    can_manage_businesses: false,
    can_export_data: false,
  },
};

export const DEFAULT_MAX_DISCOUNT_PERCENT: Record<RoleName, number> = {
  owner: 100,
  manager: 50,
  cashier: 10,
};

export interface MembershipAuthContext {
  role: RoleName;
  active: boolean;
  permissions: Partial<PermissionSet>;
  maxDiscountPercent: number;
}

export function hasPermission(
  membership: MembershipAuthContext | null | undefined,
  key: PermissionKey,
): boolean {
  if (!membership || !membership.active) return false;
  if (membership.role === 'owner') return true;
  const override = membership.permissions[key];
  if (typeof override === 'boolean') return override;
  return ROLE_PRESETS[membership.role][key];
}

export function canApplyDiscountPercent(
  membership: MembershipAuthContext | null | undefined,
  percent: number,
): boolean {
  if (!membership || !membership.active) return false;
  if (membership.role === 'owner' || hasPermission(membership, 'can_discount_above_limit')) {
    return true;
  }
  return percent <= membership.maxDiscountPercent;
}
