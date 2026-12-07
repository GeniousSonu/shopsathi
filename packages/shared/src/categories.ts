export const BUSINESS_TYPES = ['shoe', 'nursery', 'jewellery', 'cosmetics', 'general'] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

const PRELOADED_CATEGORIES: Record<BusinessType, readonly string[]> = {
  shoe: ['Men', 'Women', 'Kids', 'Sandals', 'Sports', 'Slippers'],
  nursery: ['Indoor', 'Outdoor', 'Seeds', 'Pots', 'Soil', 'Fertilizer'],
  jewellery: ['Earrings', 'Necklaces', 'Bangles', 'Rings', 'Bridal', 'Hair Accessories'],
  cosmetics: ['Skincare', 'Makeup', 'Haircare', 'Fragrance', 'Personal Care'],
  general: ['Popular', 'New Arrivals', 'Accessories', 'Other'],
};

export function getPreloadedCategories(type: BusinessType): readonly string[] {
  return PRELOADED_CATEGORIES[type] ?? PRELOADED_CATEGORIES.general;
}

/**
 * Generates a short uppercase shop code from a business name (e.g. "Bazaar Shoes" -> "BAZ1").
 */
export function generateShopCode(businessName: string, suffix = ''): string {
  const letters = businessName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3)
    .padEnd(3, 'S');
  return `${letters}${suffix}`;
}
